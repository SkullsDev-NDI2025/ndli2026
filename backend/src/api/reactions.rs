//! Shakas et commentaires sur les sessions.

use rusqlite::{params, Connection, OptionalExtension};
use serde::Deserialize;
use serde_json::{json, Value};

use super::{sessions, validate, views};
use crate::http::{created, no_content, ok, ApiError, Req, Res};

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct NewComment {
    body: String,
}

/// POST /sessions/:id/shaka
pub fn shaka(c: &mut Connection, uid: i64, sid: i64) -> Res {
    sessions::ensure_visible(c, uid, sid)?;
    let owner: i64 = c.query_row("SELECT user_id FROM surf_sessions WHERE id = ?1", [sid], |r| r.get(0))?;
    validate::ensure(owner != uid, "you cannot shaka your own session")?;
    c.execute("INSERT OR IGNORE INTO shakas (session_id, user_id) VALUES (?1, ?2)", [sid, uid])?;
    ok(views::shakas(c, sid, uid)?)
}

/// DELETE /sessions/:id/shaka
pub fn unshaka(c: &mut Connection, uid: i64, sid: i64) -> Res {
    sessions::ensure_visible(c, uid, sid)?;
    c.execute("DELETE FROM shakas WHERE session_id = ?1 AND user_id = ?2", [sid, uid])?;
    ok(views::shakas(c, sid, uid)?)
}

/// GET /sessions/:id/comments (du plus ancien au plus récent)
pub fn list(c: &Connection, uid: i64, sid: i64) -> Res {
    sessions::ensure_visible(c, uid, sid)?;
    let ids: Vec<i64> = c
        .prepare_cached("SELECT id FROM comments WHERE session_id = ?1 ORDER BY id")?
        .query_map([sid], |r| r.get(0))?
        .collect::<Result<_, _>>()?;
    let mut out = Vec::with_capacity(ids.len());
    for id in ids {
        if let Some(v) = comment(c, id, uid)? {
            out.push(v);
        }
    }
    ok(Value::Array(out))
}

/// POST /sessions/:id/comments {"body": "..."}
pub fn create(c: &mut Connection, uid: i64, sid: i64, req: &Req) -> Res {
    let b: NewComment = req.json()?;
    sessions::ensure_visible(c, uid, sid)?;
    let body = validate::text(&b.body, "body", 1, 1000)?;
    c.execute(
        "INSERT INTO comments (session_id, user_id, body) VALUES (?1, ?2, ?3)",
        params![sid, uid, body],
    )?;
    created(comment(c, c.last_insert_rowid(), uid)?.ok_or_else(ApiError::internal)?)
}

/// DELETE /comments/:id : par son auteur ou le propriétaire de la session.
pub fn delete(c: &mut Connection, uid: i64, id: i64) -> Res {
    let row: Option<(i64, i64, i64)> = c
        .query_row(
            "SELECT k.user_id, s.user_id, s.id FROM comments k JOIN surf_sessions s ON s.id = k.session_id
             WHERE k.id = ?1",
            [id],
            |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?)),
        )
        .optional()?;
    let Some((author, owner, sid)) = row else { return Err(ApiError::not_found("comment")) };
    if !views::can_see(c, uid, sid)? {
        return Err(ApiError::not_found("comment"));
    }
    if uid != author && uid != owner {
        return Err(ApiError::new(403, "not your comment"));
    }
    c.execute("DELETE FROM comments WHERE id = ?1", [id])?;
    no_content()
}

fn comment(c: &Connection, id: i64, viewer: i64) -> rusqlite::Result<Option<Value>> {
    c.prepare_cached(
        "SELECT k.user_id, u.display_name, k.body, k.created_at, s.user_id
         FROM comments k JOIN users u ON u.id = k.user_id JOIN surf_sessions s ON s.id = k.session_id
         WHERE k.id = ?1",
    )?
    .query_row([id], |r| {
        let author: i64 = r.get(0)?;
        let owner: i64 = r.get(4)?;
        Ok(json!({
            "id": id,
            "user": { "id": author, "display_name": r.get::<_, String>(1)? },
            "body": r.get::<_, String>(2)?,
            "created_at": r.get::<_, String>(3)?,
            "can_delete": viewer == author || viewer == owner,
        }))
    })
    .optional()
}
