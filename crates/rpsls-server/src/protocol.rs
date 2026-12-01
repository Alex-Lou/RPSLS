//! Wire protocol for the RPSLS multiplayer server.
//!
//! All messages are JSON with a `type` discriminator. Mirrored in TypeScript
//! at `app/src/online.ts` — keep both in sync.

use rpsls_core::constellation::{LanePlay, LaneResult};
use rpsls_core::{Move, Outcome};
use serde::{Deserialize, Serialize};
use serde_json::Value;

use crate::player_state::PlayerProgress;
use crate::wallet::{PackResult, Wallet};

/* ──────────── Client → Server ──────────── */

#[derive(Debug, Clone, Deserialize)]
#[serde(tag = "type", rename_all = "snake_case")]
pub enum ClientMessage {
    /// Hello — first message client sends after connecting.
    /// `player_id` is the client's stable local id (used to attribute global
    /// leaderboard entries). Optional for backwards-compat with old clients.
    Hello {
        nickname: String,
        #[serde(default)]
        player_id: String,
        #[serde(default)]
        claim_token: String,
        /// Optional Google Play Games / Sign-in-with-Apple ID token (JWT).
        /// When present, the server prefers its `sub` claim as the effective
        /// player_id over the client-supplied one. See `auth.rs` for the
        /// migration plan (currently parsed UNVERIFIED — scaffolding only).
        #[serde(default)]
        auth_token: String,
    },

    /// Create an email+password account. Links the current (guest) session's
    /// progression to it and grants the one-time welcome bonus. Server replies
    /// with `AuthOk` or `AuthError`. Mirrored in `app/src/online/online.ts`.
    Signup { email: String, password: String },

    /// Log into an existing email+password account. On success the session
    /// adopts the account's stable `player_id` (cross-device) and its saved
    /// progression. Replies with `AuthOk` / `AuthError`.
    Login { email: String, password: String },

    /// Sign in with Google: the client sends a Google-issued OIDC ID token; the
    /// server verifies it (RS256 + JWKS, aud/iss/exp) and maps the verified
    /// `sub` to a durable player_id. Replies `AuthOk` / `AuthError`. See
    /// `google_auth.rs`.
    GoogleLogin { id_token: String },

    /// Create a private lobby. Server replies with a 6-char code.
    CreateLobby { best_of: u8 },

    /// Join an existing private lobby by its code.
    JoinLobby { code: String },

    /// Enter the public matchmaking queue.
    JoinQueue { best_of: u8 },

    /// Leave the queue / lobby (cancel waiting).
    Cancel,

    /// Play a move in the current match.
    PlayMove { mv: Move },

    /// Enter the public matchmaking queue for a Constellation Lanes match.
    /// `win_to` = number of round-wins needed (e.g. 3 → best-of-5).
    JoinLanesQueue { win_to: u8 },

    /// Submit the 3 lane plays for the current Lanes round. Order is left
    /// to right (lane 0, lane 1, lane 2).
    PlayLanes { plays: Vec<LanePlay> },

    /// Quit the current match (forfeit). Works for both classic and lanes.
    LeaveMatch,

    /// Send a quick emoji reaction to the opponent.
    Chat { emoji: String },

    /// Keep-alive heartbeat.
    Ping,

    /// Ask the opponent for a rematch once a match has ended (classic or lanes).
    RequestRematch,

    /// Respond to the opponent's rematch offer.
    RespondRematch { accept: bool },

    /// Push player progression state to the server for persistence.
    SyncState { state: PlayerProgress },

    /// Lanes pre-match: this player confirms they're ready for the coin flip.
    /// Server tracks both sides and only triggers the coin flip when BOTH have
    /// confirmed. Idempotent — clicking twice doesn't reset anything.
    PrepReady,

    /* ──────────── Constellation CCG (Pro / Classée) — relais aveugle ──────────── */
    /// Enter the CCG matchmaking queue (`win_to` round-wins, e.g. 3 → bo5).
    /// `variant` sépare les pools (ex. "arena" = Pro, "classe" = Classée) → un
    /// joueur Pro ne matche jamais un joueur Classée. `ruleset_hash` = empreinte
    /// des règles du client (cf. arenaNet.arenaRulesetHash) : on n'apparie QUE
    /// deux clients de MÊME hash → pas de desync dû à un skew de version.
    /// `#[serde(default)]` : rétro-compatible (anciens clients → "" → pool à part).
    JoinCcgQueue {
        win_to: u8,
        #[serde(default)]
        variant: String,
        #[serde(default)]
        ruleset_hash: String,
    },

    /// Submit this player's turn intent (3 picks + optional card). The payload
    /// is OPAQUE to the server (`intent`) — a blind relay forwards it verbatim
    /// to the opponent, who resolves it locally against the shared seed.
    CcgTurn {
        round_no: u32,
        intent: Value,
        /// Empreinte de l'état vu par ce client (anti-triche Phase 4) — le serveur
        /// compare les deux clients SANS lire le jeu ; divergence → match droppé.
        #[serde(default)]
        state_hash: String,
    },

    /// Declare the CCG match outcome (the client resolves deterministically and
    /// tells the server who won so it can close + broadcast the end).
    CcgResult {
        winner: Option<PlayerSlot>,
        /// Hash du board FINAL — le serveur compare les deux déclarations
        /// (vainqueur + hash) ; désaccord → match droppé, aucun crédit.
        #[serde(default)]
        state_hash: String,
    },

    /* ──────────── Économie serveur-autoritaire (§9-B, module `wallet`) ──────────── */
    /// L'app gère l'éco serveur : crée le portefeuille au premier appel (reprise
    /// de la ligne player), puis le renvoie. À envoyer après Hello / Login.
    WalletInit,
    /// Ouvre un pack : le serveur tire les cartes et débite.
    OpenPack,
    CraftCard { card_id: String },
    BuyPremiumSet { set_id: String },
    ClaimCodex { threshold: u32 },
    /// Gains de matchs vs CPU, groupés (barème serveur, plafond quotidien).
    /// Traités en UNE opération atomique ; au plus 50 par message.
    ClaimCpuRewards { rewards: Vec<CpuReward> },
    /// Cartes de déblocage de progression (liste bornée côté serveur).
    ClaimUnlocks { card_ids: Vec<String> },
    /// Fin de saison (horloge serveur).
    ClaimSeason,
    /// Passages de niveau : `level` = niveau ACTUEL du client (calculé depuis
    /// l'XP). Le serveur paie les niveaux pas encore payés, à débit borné.
    ClaimLevel { level: u32 },
    /// Défis quotidiens réclamés (au plus 3 par date, ±1 jour du jour serveur).
    ClaimDailies { claims: Vec<DailyClaim> },
}

/// Un gain de match vs CPU à réclamer (`mode` : casual | ranked | constellation
/// | arena). Champs optionnels : anciens clients → ×1, sans anti-rejeu.
#[derive(Debug, Clone, Deserialize)]
pub struct CpuReward {
    pub mode: String,
    pub outcome: String,
    /// Id unique généré par le client (anti-rejeu, cf. `recent_claim_ids`).
    #[serde(default)]
    pub id: Option<String>,
    /// bestOf (classique) ou winTo (Constellation) → multiplicateur de longueur.
    #[serde(default)]
    pub best_of: Option<u32>,
    /// Victoire sans manche concédée (déblocage « vortex »).
    #[serde(default)]
    pub sweep: bool,
}

/// Un défi quotidien réclamé : `date` = « AAAA-MM-JJ » (jour local du client).
#[derive(Debug, Clone, Deserialize)]
pub struct DailyClaim {
    pub date: String,
    pub id: String,
}

/* ──────────── Server → Client ──────────── */

#[derive(Debug, Clone, Serialize)]
#[serde(tag = "type", rename_all = "snake_case")]
pub enum ServerMessage {
    /// Welcome — assigned a session id.
    Welcome { session_id: String },

    /// Your private lobby is open and waiting for an opponent.
    LobbyCreated { code: String, best_of: u8 },

    /// You're in the matchmaking queue; this is your queue position.
    Queued { position: u32 },

    /// A match has been found and is starting.
    MatchFound {
        match_id: String,
        opponent: OpponentInfo,
        best_of: u8,
        you_are: PlayerSlot,
    },

    /// New round started; client should prompt for move.
    RoundStart { round_no: u32, deadline_ms: u32 },

    /// Round result with both moves revealed.
    RoundResult {
        round_no: u32,
        a_move: Move,
        b_move: Move,
        outcome: Outcome,
        score_a: u8,
        score_b: u8,
    },

    /// Match has ended.
    MatchEnd {
        winner: Option<PlayerSlot>,
        score_a: u8,
        score_b: u8,
        forfeit: bool,
    },

    /// Opponent disconnected before the match ended.
    OpponentLeft,

    /* ──────────── Constellation Lanes (Phase 1) ──────────── */
    /// Lanes match has been found and is starting.
    LanesMatchFound {
        match_id: String,
        opponent: OpponentInfo,
        you_are: PlayerSlot,
        /// How many lanes per round (3 in Phase 1).
        lanes: u8,
        /// Number of round-wins required to win the match (e.g. 3 for bo5).
        win_to: u8,
    },

    /// New Lanes round started — client should show the 3-lane picker.
    LanesRoundStart { round_no: u32, deadline_ms: u32 },

    /// Lanes round resolved — both sides revealed simultaneously.
    LanesRoundResult {
        round_no: u32,
        a_plays: Vec<LanePlay>,
        b_plays: Vec<LanePlay>,
        lane_results: Vec<LaneResult>,
        /// Total points this round (Phase 1: = lanes won this round).
        a_points: u8,
        b_points: u8,
        /// Cumulative round wins so far.
        round_wins_a: u8,
        round_wins_b: u8,
    },

    /// Lanes match has ended.
    LanesMatchEnd {
        winner: Option<PlayerSlot>,
        round_wins_a: u8,
        round_wins_b: u8,
        forfeit: bool,
    },

    /// Opponent sent a chat emoji.
    Chat { from: PlayerSlot, emoji: String },

    /// Server-side error or rule violation.
    Error { code: String, message: String },

    /// Auth (signup/login) succeeded. The client adopts `player_id` +
    /// `claim_token` (for subsequent TOFU Hellos) and replaces its local
    /// progression with `state`.
    AuthOk {
        player_id: String,
        #[serde(skip_serializing_if = "Option::is_none")]
        claim_token: Option<String>,
        state: PlayerProgress,
        /// Verified account e-mail when the server knows it (Google sign-in
        /// returns it so the client can show "signed in as …" + enable logout).
        /// Omitted for e-mail/password (the client already has the typed value).
        #[serde(skip_serializing_if = "Option::is_none")]
        email: Option<String>,
    },

    /// Auth failed. `code` is intentionally generic (`invalid_credentials`,
    /// `email_taken`, `weak_password`, `rate_limited`, `auth_needed`,
    /// `server_error`) — it never reveals whether an email exists.
    AuthError { code: String },

    /// Heartbeat reply.
    Pong,

    /// The opponent has asked for a rematch — prompt to accept or decline.
    RematchOffered,

    /// Your rematch request was declined, or the opponent left — back to lobby.
    RematchDeclined,

    /// Player's saved progression loaded from the server database.
    /// Sent once after Hello when saved state exists.
    StateLoaded {
        state: PlayerProgress,
        #[serde(skip_serializing_if = "Option::is_none")]
        claim_token: Option<String>,
    },

    /// Lanes pre-match readiness tally. Sent to BOTH players from each side's
    /// perspective whenever a `PrepReady` arrives — so each client sees its
    /// own `you_ready` and the opponent's `opp_ready` directly, no slot math.
    /// Broadcast once after `LanesMatchFound` (with both false) so the UI can
    /// render the 0/2 counter immediately.
    PrepReadyState { you_ready: bool, opp_ready: bool },

    /// Lanes pre-match: both sides confirmed, the coin has been flipped, the
    /// arena now belongs to `winner`. Each client animates locally with this
    /// authoritative result; the first `LanesRoundStart` arrives a few
    /// seconds later so the verdict has time to land.
    StartCoinFlip { winner: PlayerSlot },

    /* ──────────── Constellation Classée (CCG) — relais aveugle ──────────── */
    /// CCG match found. `shared_seed` is the key add: both clients feed it to
    /// their PRNG (`engine/rng`) so they replay the SAME deterministic game
    /// (deck order, draws, card RNG) — the blind relay never resolves anything.
    CcgMatchFound {
        match_id: String,
        opponent: OpponentInfo,
        you_are: PlayerSlot,
        win_to: u8,
        shared_seed: u64,
    },

    /// The opponent's turn intent, relayed verbatim (opaque payload).
    CcgTurnRelay { from: PlayerSlot, round_no: u32, intent: Value },

    /// CCG match has ended (winner declared by a client, or forfeit).
    /// `desync` = match ANNULÉ par le serveur (hash d'état ou résultats
    /// divergents → triche/bug) : aucun résultat crédité (anti-triche Phase 4).
    CcgMatchEnd { winner: Option<PlayerSlot>, forfeit: bool, desync: bool },

    /// Portefeuille à jour après une opération réussie (`op` = nom de
    /// l'opération, ou "match_reward" pour un gain de match en ligne). Les champs
    /// optionnels décrivent ce que l'opération a produit.
    WalletUpdate {
        op: String,
        wallet: Wallet,
        #[serde(skip_serializing_if = "Option::is_none")]
        pack: Option<PackResult>,
        /// Éclats crédités (récompense CPU, saison, match en ligne).
        #[serde(skip_serializing_if = "Option::is_none")]
        eclats: Option<u64>,
        #[serde(skip_serializing_if = "Option::is_none")]
        dust: Option<u64>,
        /// Étoiles créditées (passage de niveau, saison).
        #[serde(skip_serializing_if = "Option::is_none")]
        stars: Option<u64>,
        /// Cartes ajoutées (craft, déblocages).
        #[serde(skip_serializing_if = "Vec::is_empty")]
        cards: Vec<String>,
    },

    /// Opération refusée : rien n'a changé. `code` stable (insufficient_funds,
    /// already_owned, unknown_item, not_eligible, already_claimed,
    /// wallet_not_initialized, auth_needed, server_error).
    WalletError { op: String, code: String },
}

#[derive(Debug, Clone, Copy, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "snake_case")]
pub enum PlayerSlot {
    A,
    B,
}

#[derive(Debug, Clone, Serialize)]
pub struct OpponentInfo {
    pub nickname: String,
}

/// Contrat de protocole partagé avec le client TS (`fixtures/protocol-*.json`).
#[cfg(test)]
mod tests {
    use super::*;
    use rpsls_core::constellation::LaneWinner;

    fn variant(msg: &ClientMessage) -> String {
        format!("{msg:?}").split([' ', '{']).next().unwrap_or_default().to_string()
    }

    #[test]
    fn accepts_every_client_message_the_app_sends() {
        let fixture: Vec<Value> =
            serde_json::from_str(include_str!("../../../fixtures/protocol-client.json")).unwrap();
        let variants: Vec<String> = fixture
            .into_iter()
            .map(|v| variant(&serde_json::from_value::<ClientMessage>(v.clone()).unwrap_or_else(|e| panic!("{v}: {e}"))))
            .collect();
        assert_eq!(
            variants,
            [
                "Hello", "Hello", "Signup", "Login", "GoogleLogin", "CreateLobby", "JoinLobby", "JoinQueue",
                "JoinLanesQueue", "Cancel", "PlayMove", "PlayLanes", "LeaveMatch", "Chat", "Ping",
                "RequestRematch", "RespondRematch", "PrepReady",
            ]
        );
    }

    #[test]
    fn defaults_the_optional_hello_fields() {
        let msg: ClientMessage = serde_json::from_str(r#"{"type":"hello","nickname":"Old"}"#).unwrap();
        match msg {
            ClientMessage::Hello { player_id, claim_token, auth_token, .. } => {
                assert!(player_id.is_empty() && claim_token.is_empty() && auth_token.is_empty());
            }
            other => panic!("unexpected {other:?}"),
        }
    }

    #[test]
    fn rejects_an_unknown_message_type() {
        assert!(serde_json::from_str::<ClientMessage>(r#"{"type":"nope"}"#).is_err());
    }

    #[test]
    fn serialises_server_messages_as_the_app_expects() {
        let fixture: serde_json::Map<String, Value> =
            serde_json::from_str(include_str!("../../../fixtures/protocol-server.json")).unwrap();
        let bob = || OpponentInfo { nickname: "Bob".into() };
        let crushes = || Outcome::AWins { verb: "crushes".into() };
        let rock = || LanePlay::simple(Move::Rock);
        let scissors = || LanePlay::simple(Move::Scissors);
        let messages = [
            ("welcome", ServerMessage::Welcome { session_id: "s1".into() }),
            ("lobby_created", ServerMessage::LobbyCreated { code: "ABC234".into(), best_of: 3 }),
            ("queued", ServerMessage::Queued { position: 1 }),
            ("match_found", ServerMessage::MatchFound { match_id: "m1".into(), opponent: bob(), best_of: 3, you_are: PlayerSlot::A }),
            ("round_start", ServerMessage::RoundStart { round_no: 1, deadline_ms: 10_000 }),
            (
                "round_result",
                ServerMessage::RoundResult { round_no: 1, a_move: Move::Rock, b_move: Move::Scissors, outcome: crushes(), score_a: 1, score_b: 0 },
            ),
            ("match_end", ServerMessage::MatchEnd { winner: Some(PlayerSlot::A), score_a: 2, score_b: 0, forfeit: false }),
            ("match_end_draw", ServerMessage::MatchEnd { winner: None, score_a: 0, score_b: 0, forfeit: false }),
            ("opponent_left", ServerMessage::OpponentLeft),
            (
                "lanes_match_found",
                ServerMessage::LanesMatchFound { match_id: "m2".into(), opponent: bob(), you_are: PlayerSlot::B, lanes: 3, win_to: 2 },
            ),
            ("lanes_round_start", ServerMessage::LanesRoundStart { round_no: 1, deadline_ms: 15_000 }),
            (
                "lanes_round_result",
                ServerMessage::LanesRoundResult {
                    round_no: 1,
                    a_plays: vec![rock()],
                    b_plays: vec![scissors()],
                    lane_results: vec![LaneResult { a_play: rock(), b_play: scissors(), outcome: crushes(), winner: LaneWinner::A, points: 1 }],
                    a_points: 1,
                    b_points: 0,
                    round_wins_a: 1,
                    round_wins_b: 0,
                },
            ),
            ("lanes_match_end", ServerMessage::LanesMatchEnd { winner: Some(PlayerSlot::A), round_wins_a: 2, round_wins_b: 1, forfeit: false }),
            ("chat", ServerMessage::Chat { from: PlayerSlot::B, emoji: "🔥".into() }),
            ("error", ServerMessage::Error { code: "server_full".into(), message: "busy".into() }),
            ("pong", ServerMessage::Pong),
            ("rematch_offered", ServerMessage::RematchOffered),
            ("rematch_declined", ServerMessage::RematchDeclined),
            ("prep_ready_state", ServerMessage::PrepReadyState { you_ready: true, opp_ready: false }),
            ("start_coin_flip", ServerMessage::StartCoinFlip { winner: PlayerSlot::B }),
        ];
        assert_eq!(messages.len(), fixture.len(), "chaque entrée de la fixture doit être couverte");
        for (name, msg) in messages {
            assert_eq!(serde_json::to_value(&msg).unwrap(), fixture[name], "{name}");
        }
    }
}
