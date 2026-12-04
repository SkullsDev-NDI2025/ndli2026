//! Routage et logique métier.

mod auth;
mod incidents;
pub mod photos;
pub mod mcp;
mod notifications;
mod profile;
mod reactions;
mod sessions;
mod social;
mod spots;
mod stats;
pub mod term;
mod validate;
mod views;
#[cfg(test)]
mod onboarding_tests;
#[cfg(test)]
mod notifications_tests;
#[cfg(test)]
mod incidents_tests;

use rusqlite::Connection;
use serde_json::json;

use crate::http::{ok, ApiError, Req, Res};

pub fn dispatch(c: &mut Connection, req: &Req) -> Res {
    let path: Vec<&str> = req.path.iter().map(String::as_str).collect();

    // Routes publiques
    match (req.method.as_str(), path.as_slice()) {
        ("GET", ["association", "incidents"]) => return incidents::association(c, req),
        ("GET", ["health"]) => return ok(json!({ "ok": true })),
        ("POST", ["auth", "register"]) => return auth::register(c, req),
        ("POST", ["auth", "login"]) => return auth::login(c, req),
        _ => {}
    }

    let uid = auth::authenticate(c, req)?;
    match (req.method.as_str(), path.as_slice()) {
        ("POST", ["auth", "logout"]) => auth::logout(c, req),

        ("GET", ["me"]) => profile::get(c, uid),
        ("PATCH", ["me"]) => profile::update(c, uid, req),
        ("DELETE", ["me"]) => profile::delete(c, uid),
        ("GET", ["me", "following"]) => social::following(c, uid),
        ("GET", ["me", "stats"]) => profile::stats(c, uid, req),
        ("GET", ["me", "sessions"]) => sessions::of_user(c, uid, uid, req),
        ("GET", ["me", "health-checks"]) => sessions::pending_health_checks(c, uid),
        ("GET", ["me", "mcp-tokens"]) => mcp::list_tokens(c, uid),
        ("POST", ["me", "mcp-tokens"]) => mcp::issue_token(c, uid, req),
        ("DELETE", ["me", "mcp-tokens", id]) => mcp::revoke_token(c, uid, id_of(id)?),
        ("GET", ["me", "mcp-actions", id]) => mcp::action(c, uid, id),
        ("POST", ["me", "mcp-actions", id, "approve"]) => mcp::approve(c, uid, id),
        ("GET", ["me", "notifications"]) => notifications::list(c, uid, req),
        ("GET", ["me", "notifications", "unread-count"]) => notifications::unread_count(c, uid),
        ("POST", ["me", "notifications", "read-all"]) => notifications::read_all(c, uid, req),
        ("PATCH", ["me", "notifications", id, "read"]) => notifications::mark_read(c, uid, id_of(id)?),

        ("GET", ["feed"]) => sessions::feed(c, uid, req),

        ("GET", ["spots"]) => spots::list(c, req),
        ("POST", ["spots"]) => spots::create(c, uid, req),
        ("GET", ["spots", id]) => spots::get(c, id_of(id)?),

        ("POST", ["sessions", id, "incidents"]) => incidents::create(c, uid, id_of(id)?, req),
        ("GET", ["incidents", id]) => incidents::get(c, uid, id_of(id)?),
        ("POST", ["sessions"]) => sessions::create(c, uid, req),
        ("GET", ["sessions", id, "photos"]) => photos::list(c, uid, id_of(id)?),
        ("POST", ["sessions", id, "photos"]) => photos::upload(c, uid, id_of(id)?, req),
        ("DELETE", ["sessions", id, "photos", photo]) => photos::delete(c, uid, id_of(id)?, id_of(photo)?),
        ("GET", ["sessions", id]) => sessions::get(c, uid, id_of(id)?),
        ("PATCH", ["sessions", id]) => sessions::update(c, uid, id_of(id)?, req),
        ("DELETE", ["sessions", id]) => sessions::delete(c, uid, id_of(id)?),
        ("POST", ["sessions", id, "health-check"]) => sessions::health_check(c, uid, id_of(id)?, req),
        ("POST", ["sessions", id, "health-reports"]) => sessions::report_health(c, uid, id_of(id)?, req),
        ("POST", ["sessions", id, "shaka"]) => reactions::shaka(c, uid, id_of(id)?),
        ("DELETE", ["sessions", id, "shaka"]) => reactions::unshaka(c, uid, id_of(id)?),
        ("GET", ["sessions", id, "comments"]) => reactions::list(c, uid, id_of(id)?),
        ("POST", ["sessions", id, "comments"]) => reactions::create(c, uid, id_of(id)?, req),
        ("DELETE", ["comments", id]) => reactions::delete(c, uid, id_of(id)?),

        ("GET", ["users"]) => social::search(c, uid, req),
        ("GET", ["users", id]) => social::get(c, uid, id_of(id)?),
        ("GET", ["users", id, "sessions"]) => sessions::of_user(c, uid, id_of(id)?, req),
        ("POST", ["users", id, "follow"]) => social::follow(c, uid, id_of(id)?),
        ("DELETE", ["users", id, "follow"]) => social::unfollow(c, uid, id_of(id)?),

        ("GET", ["stats", "spots"]) => stats::spots(c),

        _ => Err(ApiError::not_found("route")),
    }
}

fn id_of(s: &str) -> Result<i64, ApiError> {
    s.parse().map_err(|_| ApiError::not_found("resource"))
}
