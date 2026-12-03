//! Recherche d'utilisateurs et abonnements. Deux utilisateurs qui se suivent mutuellement sont "amis".

use rusqlite::{params, Connection};
use serde_json::Value;

use super::{validate, views};
use crate::http::{no_content, ok, ApiError, Req, Res};

/// GET /users?q=
pub fn search(c: &Connection, uid: i64, req: &Req) -> Res {
    let q = req.query.get("q").map(|s| s.trim()).unwrap_or("");
    let pattern = format!("%{}%", q.replace('\\', "\\\\").replace('%', "\\%").replace('_', "\\_"));
    let ids: Vec<i64> = c
        .prepare_cached(
            "SELECT id FROM users WHERE id <> ?1 AND display_name LIKE ?2 ESCAPE '\\'
             ORDER BY display_name LIMIT 20",
        )?
        .query_map(params![uid, pattern], |r| r.get(0))?
        .collect::<Result<_, _>>()?;
    users(c, ids, uid)
}

pub fn get(c: &Connection, uid: i64, target: i64) -> Res {
    ok(views::user(c, target, uid)?.ok_or_else(|| ApiError::not_found("user"))?)
}

pub fn following(c: &Connection, uid: i64) -> Res {
    let ids: Vec<i64> = c
        .prepare_cached(
            "SELECT f.followee_id FROM follows f JOIN users u ON u.id = f.followee_id
             WHERE f.follower_id = ?1 ORDER BY u.display_name",
        )?
        .query_map([uid], |r| r.get(0))?
        .collect::<Result<_, _>>()?;
    users(c, ids, uid)
}

pub fn follow(c: &mut Connection, uid: i64, target: i64) -> Res {
    validate::ensure(target != uid, "you cannot follow yourself")?;
    let user = views::user(c, target, uid)?.ok_or_else(|| ApiError::not_found("user"))?;
    c.execute("INSERT OR IGNORE INTO follows (follower_id, followee_id) VALUES (?1, ?2)", [uid, target])?;
    let mut user = user;
    user["i_follow"] = Value::Bool(true);
    ok(user)
}

pub fn unfollow(c: &mut Connection, uid: i64, target: i64) -> Res {
    c.execute("DELETE FROM follows WHERE follower_id = ?1 AND followee_id = ?2", [uid, target])?;
    no_content()
}

fn users(c: &Connection, ids: Vec<i64>, viewer: i64) -> Res {
    let mut out = Vec::with_capacity(ids.len());
    for id in ids {
        if let Some(u) = views::user(c, id, viewer)? {
            out.push(u);
        }
    }
    ok(Value::Array(out))
}
