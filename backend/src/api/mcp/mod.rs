//! MCP intégré au même backend : accès dédiés, portées et approbations humaines.
mod tools;
mod transport;
#[cfg(test)]
mod tests;
pub use transport::handle_http;

use std::collections::HashMap;
use rusqlite::{params, Connection, OptionalExtension};
use serde::Deserialize;
use serde_json::{json, Value};
use sha2::{Digest, Sha256};
use super::{sessions, validate, views};
use crate::{db::{self, NOW}, http::{created, no_content, ok, ApiError, Req, Res}};

#[derive(Clone, Copy)]
struct Context { token_id: i64, user_id: i64, allow_write: bool }

fn random(prefix: &str) -> Result<String, ApiError> {
    let mut bytes = [0u8; 32];
    getrandom::fill(&mut bytes).map_err(|_| ApiError::internal())?;
    Ok(format!("{prefix}{}", bytes.iter().map(|b| format!("{b:02x}")).collect::<String>()))
}
fn hash(value: &str) -> Vec<u8> { Sha256::digest(value.as_bytes()).to_vec() }

fn authenticate(c: &Connection, req: &Req) -> Result<Context, ApiError> {
    if req.token_from_cookie { return Err(ApiError::unauthorized()); }
    let token = req.token.as_deref().filter(|t| t.starts_with("laut_mcp_")).ok_or_else(ApiError::unauthorized)?;
    c.query_row(&format!("SELECT id, user_id, allow_write FROM mcp_tokens WHERE token_hash=?1 AND expires_at>{NOW}"),
        [hash(token)], |r| Ok(Context { token_id: r.get(0)?, user_id: r.get(1)?, allow_write: r.get(2)? }))
        .optional()?.ok_or_else(ApiError::unauthorized)
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct NewToken { name: String, #[serde(default)] allow_write: bool }

/// Routes d'administration réservées à la session Laut, jamais au jeton MCP.
pub fn issue_token(c: &mut Connection, uid: i64, req: &Req) -> Res {
    let body: NewToken = req.json()?;
    let name = validate::text(&body.name, "name", 1, 50)?;
    let tx = db::write_tx(c)?;
    let count: i64 = tx.query_row(&format!("SELECT count(*) FROM mcp_tokens WHERE user_id=?1 AND expires_at>{NOW}"), [uid], |r| r.get(0))?;
    if count >= 10 { return Err(ApiError::new(429, "revoke an existing MCP access first")); }
    let token = random("laut_mcp_")?;
    tx.execute("INSERT INTO mcp_tokens(user_id,name,token_hash,allow_write,expires_at) VALUES(?1,?2,?3,?4,strftime('%Y-%m-%dT%H:%M:%fZ','now','+7 days'))",
        params![uid, name, hash(&token), body.allow_write])?;
    let id = tx.last_insert_rowid();
    let access = token_view(&tx, id)?;
    tx.commit()?;
    created(json!({"token":token,"access":access}))
}
fn token_view(c: &Connection, id: i64) -> Result<Value, ApiError> {
    Ok(c.query_row("SELECT name,allow_write,created_at,expires_at FROM mcp_tokens WHERE id=?1", [id], |r| Ok(json!({
        "id":id,"name":r.get::<_,String>(0)?,"allow_write":r.get::<_,bool>(1)?,
        "created_at":r.get::<_,String>(2)?,"expires_at":r.get::<_,String>(3)?
    })))?)
}
pub fn list_tokens(c: &Connection, uid: i64) -> Res {
    let ids = c.prepare(&format!("SELECT id FROM mcp_tokens WHERE user_id=?1 AND expires_at>{NOW} ORDER BY id DESC"))?
        .query_map([uid], |r| r.get::<_,i64>(0))?.collect::<Result<Vec<_>,_>>()?;
    let items = ids.into_iter().map(|id| token_view(c,id)).collect::<Result<Vec<_>,_>>()?;
    ok(json!(items))
}
pub fn revoke_token(c: &mut Connection, uid: i64, id: i64) -> Res {
    if c.execute("DELETE FROM mcp_tokens WHERE id=?1 AND user_id=?2", [id,uid])? == 0 {
        return Err(ApiError::not_found("MCP access"));
    }
    no_content()
}
fn internal(body: Value) -> Req {
    Req { method:"POST".into(), path:vec![], query:HashMap::new(), token:None, token_from_cookie:false,
        cookie_mode:false, csrf_header:false, body:body.to_string().into_bytes() }
}
fn confirmation_url(id: &str) -> String {
    let base = std::env::var("LAUT_WEB_URL").unwrap_or_else(|_| "https://laut.4loop.org".into());
    format!("{}/mcp/confirm/{id}", base.trim_end_matches('/'))
}

fn prepare(c: &mut Connection, context: Context, payload: Value) -> Result<Value, ApiError> {
    if !context.allow_write { return Err(ApiError::new(403,"read-only MCP access")); }
    let tx = db::write_tx(c)?;
    tx.execute(&format!("DELETE FROM mcp_actions WHERE token_id=?1 AND executed_at IS NULL AND expires_at<={NOW}"), [context.token_id])?;
    let count: i64 = tx.query_row("SELECT count(*) FROM mcp_actions WHERE token_id=?1 AND executed_at IS NULL", [context.token_id], |r| r.get(0))?;
    if count >= 20 { return Err(ApiError::new(429,"too many pending confirmations")); }
    let preview = sessions::preview_create(&tx, context.user_id, &internal(payload))?;
    let id = random("action_")?;
    tx.execute("INSERT INTO mcp_actions(id,token_id,payload,expires_at) VALUES(?1,?2,?3,strftime('%Y-%m-%dT%H:%M:%fZ','now','+10 minutes'))",
        params![id, context.token_id, preview["session"].to_string()])?;
    tx.commit()?;
    Ok(json!({"action_id":id,"confirmation_url":confirmation_url(&id),"preview":preview,
        "status":"awaiting_user_approval","instructions":"Présenter le récapitulatif et ce lien à l’utilisateur. Seul l’utilisateur connecté dans Laut peut autoriser l’ajout. Appeler ajouter_session ensuite avec cet action_id inchangé."}))
}

pub fn action(c: &Connection, uid: i64, id: &str) -> Res {
    let row: Option<(String, String, String, Option<String>, Option<String>, Option<i64>)> = c.query_row(
        &format!("SELECT a.payload,t.name,a.expires_at,a.approved_at,a.executed_at,a.session_id
            FROM mcp_actions a JOIN mcp_tokens t ON t.id=a.token_id
            WHERE a.id=?1 AND t.user_id=?2 AND t.expires_at>{NOW}"),
        params![id,uid], |r| Ok((r.get(0)?,r.get(1)?,r.get(2)?,r.get(3)?,r.get(4)?,r.get(5)?))).optional()?;
    let Some((payload,name,expires,approved,executed,sid)) = row else { return Err(ApiError::not_found("MCP action")) };
    let payload: Value = serde_json::from_str(&payload).map_err(|_| ApiError::internal())?;
    let spot_id = payload["spot_id"].as_i64().ok_or_else(ApiError::internal)?;
    let expired: bool = c.query_row(&format!("SELECT ?1<={NOW}"), [&expires], |r| r.get(0))?;
    ok(json!({"id":id,"access_name":name,"session":payload,"spot":views::spot_or_null(c,Some(spot_id))?,
        "expires_at":expires,"expired":expired,"approved_at":approved,"executed_at":executed,"session_id":sid}))
}

pub fn approve(c: &mut Connection, uid: i64, id: &str) -> Res {
    let changed = c.execute(&format!("UPDATE mcp_actions SET approved_at=coalesce(approved_at,{NOW})
        WHERE id=?1 AND expires_at>{NOW} AND executed_at IS NULL AND token_id IN
        (SELECT id FROM mcp_tokens WHERE user_id=?2 AND allow_write=1 AND expires_at>{NOW})"), params![id,uid])?;
    if changed == 0 { return Err(ApiError::not_found("pending MCP action")); }
    action(c,uid,id)
}

fn safe_session(value: &Value) -> Value {
    let mut out = serde_json::Map::new();
    for key in ["id","spot","session_date","start_time","duration_min","title","notes","wave_quality","crowd","visibility"] {
        out.insert(key.into(),value[key].clone());
    }
    Value::Object(out)
}

fn execute(c: &mut Connection, context: Context, id: &str) -> Result<Value, ApiError> {
    if !context.allow_write { return Err(ApiError::new(403,"read-only MCP access")); }
    let tx = db::write_tx(c)?;
    let row: Option<(String,bool,bool,bool,Option<i64>)> = tx.query_row(&format!(
        "SELECT payload,expires_at>{NOW},approved_at IS NOT NULL,executed_at IS NOT NULL,session_id
         FROM mcp_actions WHERE id=?1 AND token_id=?2"), params![id,context.token_id],
        |r| Ok((r.get(0)?,r.get(1)?,r.get(2)?,r.get(3)?,r.get(4)?))).optional()?;
    let Some((payload,valid,approved,executed,sid)) = row else { return Err(ApiError::not_found("MCP action")) };
    let result = if executed {
        let sid = sid.ok_or_else(|| ApiError::new(410,"session already removed; action cannot be replayed"))?;
        views::session(&tx,sid,context.user_id)?.ok_or_else(||ApiError::not_found("session"))?
    } else {
        if !valid { return Err(ApiError::new(410,"confirmation expired; prepare a new session")); }
        if !approved { return Err(ApiError::new(409,format!("User approval required in Laut: {}", confirmation_url(id)))); }
        let payload = serde_json::from_str(&payload).map_err(|_| ApiError::internal())?;
        let result = sessions::create_in_transaction(&tx,context.user_id,&internal(payload))?.body.ok_or_else(ApiError::internal)?;
        tx.execute(&format!("UPDATE mcp_actions SET executed_at={NOW},session_id=?2 WHERE id=?1"), params![id,result["id"].as_i64()])?;
        result
    };
    tx.commit()?;
    Ok(json!({"session":safe_session(&result),"action_id":id}))
}
