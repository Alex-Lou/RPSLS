//! Server-authoritative match engine.
//!
//! Each match runs as its own async task. It owns the two players' sessions,
//! receives their moves via channels, resolves rounds with `rpsls-core`, and
//! broadcasts results.

use std::sync::Arc;
use std::time::Duration;

use rpsls_core::{Match, MatchStatus, Move};
use tokio::sync::mpsc;
use tokio::time::{timeout_at, Instant};
use uuid::Uuid;

use crate::protocol::{OpponentInfo, PlayerSlot, ServerMessage};
use crate::session::Session;

/// Time given to each player to pick a move.
const PICK_DEADLINE: Duration = Duration::from_secs(10);

/// Commands sent to a running match.
#[derive(Debug)]
pub enum MatchCommand {
    Move { slot: PlayerSlot, mv: Move },
    Leave { slot: PlayerSlot },
    Chat { slot: PlayerSlot, emoji: String },
    RequestRematch { slot: PlayerSlot },
    RespondRematch { slot: PlayerSlot, accept: bool },
}

pub fn start_match(
    a: Arc<Session>,
    b: Arc<Session>,
    best_of: u8,
    on_end: Box<dyn FnOnce() + Send>,
) -> mpsc::UnboundedSender<MatchCommand> {
    let (tx, rx) = mpsc::unbounded_channel();
    tokio::spawn(async move {
        run_match(a, b, best_of, rx).await;
        on_end();
    });
    tx
}

async fn run_match(
    a: Arc<Session>,
    b: Arc<Session>,
    best_of: u8,
    mut rx: mpsc::UnboundedReceiver<MatchCommand>,
) {
    a.set_in_match(true);
    b.set_in_match(true);

    // Outer loop: one pass per match. A clean (non-forfeit) finish opens a
    // rematch window; if both players agree we loop and replay against the same
    // opponent with the same settings, reusing this task so the server's
    // in_match routing stays valid the whole time.
    loop {
        let match_id = Uuid::new_v4().to_string();

        a.send(ServerMessage::MatchFound {
            match_id: match_id.clone(),
            opponent: OpponentInfo {
                nickname: b.nickname(),
            },
            best_of,
            you_are: PlayerSlot::A,
        });
        b.send(ServerMessage::MatchFound {
            match_id: match_id.clone(),
            opponent: OpponentInfo {
                nickname: a.nickname(),
            },
            best_of,
            you_are: PlayerSlot::B,
        });

        let mut m = Match::new(best_of);
        let mut round_no = 0u32;
        let mut forfeited = false;

        loop {
            if m.status() != MatchStatus::InProgress {
                break;
            }
            round_no += 1;
            let deadline_ms = PICK_DEADLINE.as_millis() as u32;
            a.send(ServerMessage::RoundStart {
                round_no,
                deadline_ms,
            });
            b.send(ServerMessage::RoundStart {
                round_no,
                deadline_ms,
            });

            let (a_move, b_move, forfeit_slot) = collect_round_moves(&mut rx, &a, &b).await;

            // Forfeit handling: someone left.
            if let Some(slot) = forfeit_slot {
                let other = match slot {
                    PlayerSlot::A => &b,
                    PlayerSlot::B => &a,
                };
                other.send(ServerMessage::OpponentLeft);
                let (score_a, score_b) = match slot {
                    PlayerSlot::A => (0, m.target()),
                    PlayerSlot::B => (m.target(), 0),
                };
                broadcast_match_end(&a, &b, Some(other_slot(slot)), score_a, score_b, true);
                forfeited = true;
                break;
            }

            let a_mv = a_move.expect("forfeit handled above");
            let b_mv = b_move.expect("forfeit handled above");
            let _ = m.play(a_mv, b_mv);
            let last = m.rounds.last().expect("just played");

            // Send result to both players.
            let msg = ServerMessage::RoundResult {
                round_no,
                a_move: a_mv,
                b_move: b_mv,
                outcome: last.outcome.clone(),
                score_a: m.score_a,
                score_b: m.score_b,
            };
            a.send(msg.clone());
            b.send(msg);

            // Pause so clients can play the full reveal sequence (countdown
            // "Rock-Paper-Scissors-SHOOT!" ≈1.4s + verdict savouring ≈1.5s)
            // before we kick off the next round.
            tokio::time::sleep(Duration::from_millis(3500)).await;
        }

        if !forfeited {
            let winner = match m.status() {
                MatchStatus::AWon => Some(PlayerSlot::A),
                MatchStatus::BWon => Some(PlayerSlot::B),
                MatchStatus::InProgress => None,
            };
            broadcast_match_end(&a, &b, winner, m.score_a, m.score_b, false);
        }

        // A forfeit means a player already left — no rematch. A clean finish
        // opens the handshake window.
        if forfeited {
            break;
        }
        match rematch_window(&a, &b, &mut rx).await {
            RematchOutcome::Restart => continue,
            RematchOutcome::Done => break,
        }
    }

    a.set_in_match(false);
    b.set_in_match(false);
}

/// How the post-match rematch window resolved.
enum RematchOutcome {
    /// Both players agreed — replay the match in this same task.
    Restart,
    /// Declined, left, or timed out — end the task.
    Done,
}

/// Waits for the rematch handshake after a clean finish: one side asks (the
/// other gets `RematchOffered`), who accepts (replay) or declines (the asker
/// gets `RematchDeclined`). Gives up after 30s.
async fn rematch_window(
    a: &Arc<Session>,
    b: &Arc<Session>,
    rx: &mut mpsc::UnboundedReceiver<MatchCommand>,
) -> RematchOutcome {
    // Échéance FIXE : un message (ex. Chat) ne relance pas la fenêtre, sinon
    // la task pourrait vivre indéfiniment.
    let deadline = Instant::now() + Duration::from_secs(30);
    let mut offered_by: Option<PlayerSlot> = None;
    loop {
        match timeout_at(deadline, rx.recv()).await {
            Err(_) | Ok(None) => return RematchOutcome::Done,
            Ok(Some(cmd)) => match cmd {
                MatchCommand::RequestRematch { slot } => match offered_by {
                    None => {
                        offered_by = Some(slot);
                        session_for(other_slot(slot), a, b).send(ServerMessage::RematchOffered);
                    }
                    // The other side had already asked → both want it.
                    Some(prev) if prev != slot => return RematchOutcome::Restart,
                    Some(_) => {}
                },
                MatchCommand::RespondRematch { slot, accept } => {
                    // Only the offered side answering a pending offer counts.
                    let asker = match offered_by {
                        Some(asker) if asker == other_slot(slot) => asker,
                        _ => continue,
                    };
                    if accept {
                        return RematchOutcome::Restart;
                    }
                    session_for(asker, a, b).send(ServerMessage::RematchDeclined);
                    return RematchOutcome::Done;
                }
                MatchCommand::Leave { slot } => {
                    if let Some(asker) = offered_by {
                        if asker != slot {
                            session_for(asker, a, b).send(ServerMessage::RematchDeclined);
                        }
                    }
                    return RematchOutcome::Done;
                }
                MatchCommand::Move { .. } => {}
                MatchCommand::Chat { slot, emoji } => {
                    session_for(other_slot(slot), a, b)
                        .send(ServerMessage::Chat { from: slot, emoji });
                }
            },
        }
    }
}

fn session_for<'s>(slot: PlayerSlot, a: &'s Arc<Session>, b: &'s Arc<Session>) -> &'s Arc<Session> {
    match slot {
        PlayerSlot::A => a,
        PlayerSlot::B => b,
    }
}

async fn collect_round_moves(
    rx: &mut mpsc::UnboundedReceiver<MatchCommand>,
    a: &Arc<Session>,
    b: &Arc<Session>,
) -> (Option<Move>, Option<Move>, Option<PlayerSlot>) {
    let mut a_move: Option<Move> = None;
    let mut b_move: Option<Move> = None;

    // ABSOLUTE deadline for the round: a message (e.g. Chat spam) must not
    // re-arm it, or the idle side could stall the match forever and win by
    // the opponent leaving.
    let deadline = Instant::now() + PICK_DEADLINE + Duration::from_secs(2);
    while a_move.is_none() || b_move.is_none() {
        let next = timeout_at(deadline, rx.recv()).await;
        match next {
            Err(_) => {
                // Both players idle past the deadline. Treat as forfeit by
                // whichever side hasn't played. If both idle, A forfeits.
                let forfeit = if a_move.is_none() {
                    PlayerSlot::A
                } else {
                    PlayerSlot::B
                };
                return (a_move, b_move, Some(forfeit));
            }
            Ok(None) => {
                // Channel closed unexpectedly — treat as A leaving.
                return (a_move, b_move, Some(PlayerSlot::A));
            }
            Ok(Some(cmd)) => match cmd {
                MatchCommand::Move { slot, mv } => match slot {
                    PlayerSlot::A => a_move = Some(mv),
                    PlayerSlot::B => b_move = Some(mv),
                },
                MatchCommand::Leave { slot } => return (a_move, b_move, Some(slot)),
                MatchCommand::Chat { slot, emoji } => {
                    // Relay to the other player only.
                    let target = match slot {
                        PlayerSlot::A => b,
                        PlayerSlot::B => a,
                    };
                    target.send(ServerMessage::Chat { from: slot, emoji });
                }
                // The rematch handshake only matters after a match — ignore mid-round.
                MatchCommand::RequestRematch { .. } | MatchCommand::RespondRematch { .. } => {}
            },
        }
    }
    (a_move, b_move, None)
}

fn other_slot(s: PlayerSlot) -> PlayerSlot {
    match s {
        PlayerSlot::A => PlayerSlot::B,
        PlayerSlot::B => PlayerSlot::A,
    }
}

fn broadcast_match_end(
    a: &Arc<Session>,
    b: &Arc<Session>,
    winner: Option<PlayerSlot>,
    score_a: u8,
    score_b: u8,
    forfeit: bool,
) {
    let msg = ServerMessage::MatchEnd {
        winner,
        score_a,
        score_b,
        forfeit,
    };
    a.send(msg.clone());
    b.send(msg);
    crate::wallet::handlers::credit_match_end(a, b, winner, forfeit, "online", false);

    // Record the decisive result on the global ladder (winner +LP, loser -LP).
    if let Some(slot) = winner {
        let (w, l) = match slot {
            PlayerSlot::A => (a, b),
            PlayerSlot::B => (b, a),
        };
        crate::leaderboard::record_result(w.player_id(), w.nickname(), l.player_id(), l.nickname());
    }
}

#[cfg(test)]
mod tests {
    use std::sync::atomic::Ordering;

    use super::*;
    use crate::test_sessions::{drain, end_signal, recv_until, session, Inbox};

    struct Game {
        cmd: mpsc::UnboundedSender<MatchCommand>,
        ended: tokio::sync::oneshot::Receiver<()>,
        a: (Arc<Session>, Inbox),
        b: (Arc<Session>, Inbox),
    }

    fn start(best_of: u8) -> Game {
        let (a, b) = (session("a"), session("b"));
        let (on_end, ended) = end_signal();
        let cmd = start_match(a.0.clone(), b.0.clone(), best_of, on_end);
        Game { cmd, ended, a, b }
    }

    fn mv(slot: PlayerSlot, mv: Move) -> MatchCommand {
        MatchCommand::Move { slot, mv }
    }

    fn is_match_end(m: &ServerMessage) -> bool {
        matches!(m, ServerMessage::MatchEnd { .. })
    }

    #[tokio::test(start_paused = true)]
    async fn plays_a_best_of_one_to_the_end() {
        let mut g = start(1);
        g.cmd.send(mv(PlayerSlot::A, Move::Rock)).unwrap();
        g.cmd.send(mv(PlayerSlot::B, Move::Scissors)).unwrap();
        let seen = recv_until(&mut g.a.1, is_match_end).await;
        assert!(matches!(seen[0], ServerMessage::MatchFound { you_are: PlayerSlot::A, best_of: 1, .. }));
        assert!(matches!(seen[1], ServerMessage::RoundStart { round_no: 1, .. }));
        assert!(matches!(seen[2], ServerMessage::RoundResult { score_a: 1, score_b: 0, .. }));
        assert!(matches!(
            seen[3],
            ServerMessage::MatchEnd { winner: Some(PlayerSlot::A), score_a: 1, score_b: 0, forfeit: false }
        ));
        drop(g.cmd);
        g.ended.await.unwrap();
        assert!(!g.a.0.in_match.load(Ordering::SeqCst) && !g.b.0.in_match.load(Ordering::SeqCst));
    }

    #[tokio::test(start_paused = true)]
    async fn keeps_playing_through_draws() {
        let mut g = start(1);
        for (a, b) in [(Move::Rock, Move::Rock), (Move::Paper, Move::Rock)] {
            g.cmd.send(mv(PlayerSlot::A, a)).unwrap();
            g.cmd.send(mv(PlayerSlot::B, b)).unwrap();
        }
        let seen = recv_until(&mut g.b.1, is_match_end).await;
        assert_eq!(seen.iter().filter(|m| matches!(m, ServerMessage::RoundStart { .. })).count(), 2);
        assert!(matches!(seen.last(), Some(ServerMessage::MatchEnd { winner: Some(PlayerSlot::A), .. })));
    }

    #[tokio::test(start_paused = true)]
    async fn a_leave_is_a_forfeit_with_no_rematch() {
        let mut g = start(3);
        g.cmd.send(MatchCommand::Leave { slot: PlayerSlot::A }).unwrap();
        let seen = recv_until(&mut g.b.1, is_match_end).await;
        assert!(seen.iter().any(|m| matches!(m, ServerMessage::OpponentLeft)));
        assert!(matches!(
            seen.last(),
            Some(ServerMessage::MatchEnd { winner: Some(PlayerSlot::B), score_a: 0, score_b: 2, forfeit: true })
        ));
        let start = Instant::now();
        g.ended.await.unwrap();
        assert!(start.elapsed() < Duration::from_secs(1), "pas de fenêtre de revanche après un abandon");
    }

    #[tokio::test(start_paused = true)]
    async fn an_idle_player_forfeits_after_the_deadline() {
        let mut g = start(3);
        g.cmd.send(mv(PlayerSlot::B, Move::Spock)).unwrap();
        let seen = recv_until(&mut g.a.1, is_match_end).await;
        assert!(matches!(seen.last(), Some(ServerMessage::MatchEnd { winner: Some(PlayerSlot::B), forfeit: true, .. })));
    }

    #[tokio::test(start_paused = true)]
    async fn relays_chat_to_the_opponent_only() {
        let mut g = start(1);
        g.cmd.send(MatchCommand::Chat { slot: PlayerSlot::A, emoji: "🔥".into() }).unwrap();
        g.cmd.send(mv(PlayerSlot::A, Move::Rock)).unwrap();
        g.cmd.send(mv(PlayerSlot::B, Move::Lizard)).unwrap();
        let b_seen = recv_until(&mut g.b.1, is_match_end).await;
        assert!(b_seen.iter().any(|m| matches!(m, ServerMessage::Chat { from: PlayerSlot::A, .. })));
        let a_seen = recv_until(&mut g.a.1, is_match_end).await;
        assert!(!a_seen.iter().any(|m| matches!(m, ServerMessage::Chat { .. })));
    }

    #[tokio::test(start_paused = true)]
    async fn replays_when_both_agree_to_a_rematch() {
        let mut g = start(1);
        g.cmd.send(mv(PlayerSlot::A, Move::Rock)).unwrap();
        g.cmd.send(mv(PlayerSlot::B, Move::Scissors)).unwrap();
        recv_until(&mut g.b.1, is_match_end).await;
        g.cmd.send(MatchCommand::RequestRematch { slot: PlayerSlot::A }).unwrap();
        recv_until(&mut g.b.1, |m| matches!(m, ServerMessage::RematchOffered)).await;
        g.cmd.send(MatchCommand::RespondRematch { slot: PlayerSlot::B, accept: true }).unwrap();
        recv_until(&mut g.b.1, |m| matches!(m, ServerMessage::MatchFound { .. })).await;
        g.cmd.send(MatchCommand::Leave { slot: PlayerSlot::B }).unwrap();
        g.ended.await.unwrap();
    }

    #[tokio::test(start_paused = true)]
    async fn tells_the_asker_when_the_rematch_is_declined() {
        let mut g = start(1);
        g.cmd.send(mv(PlayerSlot::A, Move::Rock)).unwrap();
        g.cmd.send(mv(PlayerSlot::B, Move::Scissors)).unwrap();
        recv_until(&mut g.b.1, is_match_end).await;
        g.cmd.send(MatchCommand::RequestRematch { slot: PlayerSlot::A }).unwrap();
        recv_until(&mut g.b.1, |m| matches!(m, ServerMessage::RematchOffered)).await;
        g.cmd.send(MatchCommand::RespondRematch { slot: PlayerSlot::B, accept: false }).unwrap();
        g.ended.await.unwrap();
        assert!(drain(&mut g.a.1).iter().any(|m| matches!(m, ServerMessage::RematchDeclined)));
    }
}
