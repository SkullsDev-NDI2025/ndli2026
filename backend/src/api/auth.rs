//! Inscription, connexion, jetons d'accès.
//! Mots de passe : bcrypt. Jetons : 32 octets aléatoires, stockés hachés (SHA-256).
//!
//! Deux transports pour le même jeton :
//! - mobile : renvoyé dans le corps, puis envoyé en `Authorization: Bearer` ;
//! - web (`X-Auth-Mode: cookie`) : posé dans un cookie HttpOnly, jamais exposé au JavaScript.

use std::sync::OnceLock;

use rusqlite::{params, Connection, OptionalExtension};
use serde::Deserialize;
use serde_json::{json, Value};
use sha2::{Digest, Sha256};

use super::{validate, views};
use crate::{
    db::{self, NOW},
    http::{config, no_content, reply, ApiError, Req, Res, SESSION_COOKIE},
};

const BCRYPT_COST: u32 = 10;
const SESSION_DAYS: u32 = 30;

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
    let uid = tx.last_insert_rowid();
    let token = issue_token(&tx, uid)?;
    let user = views::me(&tx, uid)?;
    tx.commit()?;
    session_reply(201, req, &token, user)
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
            let token = issue_token(&tx, uid)?;
            let user = views::me(&tx, uid)?;
            tx.commit()?;
            session_reply(200, req, &token, user)
        }
        _ => Err(ApiError::new(401, "invalid credentials")),
    }
}

pub fn logout(c: &mut Connection, req: &Req) -> Res {
    if let Some(t) = &req.token {
        c.execute("DELETE FROM auth_tokens WHERE token_hash = ?1", [sha256(t)])?;
    }
    let r = no_content()?;
    Ok(if req.token_from_cookie || req.cookie_mode { r.with_header("Set-Cookie", session_cookie("", 0)) } else { r })
}

/// Renvoie l'id de l'utilisateur authentifié (header Bearer ou cookie de session).
pub fn authenticate(c: &Connection, req: &Req) -> Result<i64, ApiError> {
    let token = req.token.as_deref().ok_or_else(ApiError::unauthorized)?;
    // CSRF : un navigateur joint le cookie à toute requête vers l'API, même lancée par un
    // autre site. Exiger un header personnalisé force un contrôle CORS, que seules les
    // origines autorisées passent.
    if req.token_from_cookie && req.is_unsafe() && !req.csrf_header {
        return Err(ApiError::new(403, "missing X-Requested-With header"));
    }
    c.prepare_cached(&format!(
        "SELECT user_id FROM auth_tokens WHERE token_hash = ?1 AND expires_at > {NOW}"
    ))?
    .query_row([sha256(token)], |r| r.get(0))
    .optional()?
    .ok_or_else(ApiError::unauthorized)
}

/// Réponse de connexion : jeton dans le corps (mobile) ou dans un cookie HttpOnly (web).
fn session_reply(status: u16, req: &Req, token: &str, user: Value) -> Res {
    if req.cookie_mode {
        Ok(reply(status, Some(json!({ "user": user })))
            .with_header("Set-Cookie", session_cookie(token, SESSION_DAYS * 86_400)))
    } else {
        Ok(reply(status, Some(json!({ "token": token, "user": user }))))
    }
}

fn session_cookie(value: &str, max_age: u32) -> String {
    let secure = if config().cookie_secure { "; Secure" } else { "" };
    format!("{SESSION_COOKIE}={value}; Path=/; Max-Age={max_age}; HttpOnly; SameSite=Lax{secure}")
}

fn issue_token(c: &Connection, uid: i64) -> Result<String, ApiError> {
    let mut raw = [0u8; 32];
    getrandom::fill(&mut raw).map_err(|_| ApiError::internal())?;
    let token: String = raw.iter().map(|b| format!("{b:02x}")).collect();
    c.execute(
        &format!(
            "INSERT INTO auth_tokens (token_hash, user_id, expires_at)
             VALUES (?1, ?2, strftime('%Y-%m-%dT%H:%M:%fZ', 'now', '+{SESSION_DAYS} days'))"
        ),
        params![sha256(&token), uid],
    )?;
    Ok(token)
}

fn sha256(s: &str) -> Vec<u8> {
    Sha256::digest(s.as_bytes()).to_vec()
}

fn dummy_hash() -> &'static str {
    static HASH: OnceLock<String> = OnceLock::new();
    HASH.get_or_init(|| bcrypt::hash("timing-equalizer", BCRYPT_COST).unwrap_or_default())
}
