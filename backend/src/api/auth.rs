//! Inscription, connexion, jetons d'accès.
//! Mots de passe : bcrypt. Jetons : 32 octets aléatoires, stockés hachés (SHA-256).

use std::sync::OnceLock;

use rusqlite::{params, Connection, OptionalExtension};
use serde::Deserialize;
use serde_json::{json, Value};
use sha2::{Digest, Sha256};

use super::{validate, views};
use crate::{
    db::{self, NOW},
    http::{created, no_content, ok, ApiError, Req, Res},
};

const BCRYPT_COST: u32 = 10;

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct Register {
    email: String,
    password: String,
    display_name: String,
    #[serde(default)]
    health_consent: bool,
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct Login {
    email: String,
    password: String,
}

pub fn register(c: &mut Connection, req: &Req) -> Res {
    let b: Register = req.json()?;
    let email = validate::email(&b.email)?;
    let name = validate::text(&b.display_name, "display_name", 1, 50)?;
    validate::password(&b.password)?;
    let hash = bcrypt::hash(&b.password, BCRYPT_COST).map_err(|_| ApiError::internal())?;

    let tx = db::write_tx(c)?;
    tx.execute(
        &format!(
            "INSERT INTO users (email, password_hash, display_name, health_consent_at)
             VALUES (?1, ?2, ?3, CASE WHEN ?4 THEN {NOW} END)"
        ),
        params![email, hash, name, b.health_consent],
    )
    .map_err(|e| match ApiError::from(e) {
        e if e.status == 409 => ApiError::new(409, "email already registered"),
        e => e,
    })?;
    let session = issue_token(&tx, tx.last_insert_rowid())?;
    tx.commit()?;
    created(session)
}

pub fn login(c: &mut Connection, req: &Req) -> Res {
    let b: Login = req.json()?;
    let user: Option<(i64, String)> = c
        .query_row(
            "SELECT id, password_hash FROM users WHERE email = ?1",
            [b.email.trim().to_lowercase()],
            |r| Ok((r.get(0)?, r.get(1)?)),
        )
        .optional()?;

    // bcrypt est toujours exécuté, même pour un email inconnu : le temps de réponse
    // ne révèle pas si le compte existe.
    let hash = user.as_ref().map_or(dummy_hash(), |u| u.1.as_str());
    let valid = bcrypt::verify(&b.password, hash).unwrap_or(false);

    match user {
        Some((uid, _)) if valid => {
            let tx = db::write_tx(c)?;
            tx.execute(&format!("DELETE FROM auth_tokens WHERE expires_at < {NOW}"), [])?;
            let session = issue_token(&tx, uid)?;
            tx.commit()?;
            ok(session)
        }
        _ => Err(ApiError::new(401, "invalid credentials")),
    }
}

pub fn logout(c: &mut Connection, req: &Req) -> Res {
    if let Some(t) = &req.token {
        c.execute("DELETE FROM auth_tokens WHERE token_hash = ?1", [sha256(t)])?;
    }
    no_content()
}

/// Renvoie l'id de l'utilisateur authentifié par le header `Authorization: Bearer <token>`.
pub fn authenticate(c: &Connection, req: &Req) -> Result<i64, ApiError> {
    let token = req.token.as_deref().ok_or_else(ApiError::unauthorized)?;
    c.prepare_cached(&format!(
        "SELECT user_id FROM auth_tokens WHERE token_hash = ?1 AND expires_at > {NOW}"
    ))?
    .query_row([sha256(token)], |r| r.get(0))
    .optional()?
    .ok_or_else(ApiError::unauthorized)
}

fn issue_token(c: &Connection, uid: i64) -> Result<Value, ApiError> {
    let mut raw = [0u8; 32];
    getrandom::fill(&mut raw).map_err(|_| ApiError::internal())?;
    let token: String = raw.iter().map(|b| format!("{b:02x}")).collect();
    c.execute(
        "INSERT INTO auth_tokens (token_hash, user_id, expires_at)
         VALUES (?1, ?2, strftime('%Y-%m-%dT%H:%M:%fZ', 'now', '+30 days'))",
        params![sha256(&token), uid],
    )?;
    Ok(json!({ "token": token, "user": views::me(c, uid)? }))
}

fn sha256(s: &str) -> Vec<u8> {
    Sha256::digest(s.as_bytes()).to_vec()
}

fn dummy_hash() -> &'static str {
    static HASH: OnceLock<String> = OnceLock::new();
    HASH.get_or_init(|| bcrypt::hash("timing-equalizer", BCRYPT_COST).unwrap_or_default())
}
