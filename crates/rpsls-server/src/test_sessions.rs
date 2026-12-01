//! Sessions factices pour tester les moteurs de match sans WebSocket.
//!
//! `player_id` reste vide : les crédits de fin de match (portefeuille, ladder)
//! sont alors ignorés, aucun appel Redis n'est tenté.

use std::sync::Arc;

use tokio::sync::{mpsc, oneshot};

use crate::protocol::ServerMessage;
use crate::session::{Session, OUTGOING_CAPACITY};

pub type Inbox = mpsc::Receiver<ServerMessage>;

/// Une session et la boîte où arrivent les messages que le serveur lui envoie.
pub fn session(id: &str) -> (Arc<Session>, Inbox) {
    let (tx, rx) = mpsc::channel(OUTGOING_CAPACITY);
    let s = Session::new(id.into(), id.into(), tx, std::net::IpAddr::from([127, 0, 0, 1]));
    (Arc::new(s), rx)
}

/// Callback `on_end` d'un moteur + le signal qu'il a été appelé.
pub fn end_signal() -> (Box<dyn FnOnce() + Send>, oneshot::Receiver<()>) {
    let (tx, rx) = oneshot::channel();
    (Box::new(move || { let _ = tx.send(()); }), rx)
}

/// Consomme les messages jusqu'au premier qui satisfait `pred` (inclus) et les renvoie.
pub async fn recv_until(inbox: &mut Inbox, pred: impl Fn(&ServerMessage) -> bool) -> Vec<ServerMessage> {
    let mut seen = Vec::new();
    while let Some(msg) = inbox.recv().await {
        let done = pred(&msg);
        seen.push(msg);
        if done {
            return seen;
        }
    }
    panic!("boîte fermée avant le message attendu ; reçus : {seen:?}");
}

/// Tous les messages déjà arrivés, sans attendre.
pub fn drain(inbox: &mut Inbox) -> Vec<ServerMessage> {
    let mut out = Vec::new();
    while let Ok(msg) = inbox.try_recv() {
        out.push(msg);
    }
    out
}
