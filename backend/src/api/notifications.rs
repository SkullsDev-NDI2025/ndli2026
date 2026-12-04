//! Centre de notifications privé. Les rappels sont matérialisés à la consultation,
//! selon la fenêtre J+1 à J+3 déjà utilisée par /me/health-checks (jours UTC).
use rusqlite::{params, Connection};
use serde::Deserialize;
use serde_json::json;

use super::views;
use crate::{db::{self, NOW}, http::{no_content, ok, ApiError, Req, Res}};

const PAGE_SIZE: usize = 30;

fn visible() -> String {
    format!("n.user_id = ?1 AND (n.kind = 'follow' OR ({} AND (n.kind <> 'health_reminder' OR
        (u.health_consent_at IS NOT NULL AND s.user_id = ?1 AND s.health_status IS NULL
         AND s.session_date BETWEEN date('now', '-3 days') AND date('now', '-1 day')
         AND n.reminder_hours = CASE WHEN s.session_date = date('now', '-1 day') THEN 24 ELSE 48 END))))", views::VISIBLE)
}
const JOINS: &str = "FROM notifications n LEFT JOIN surf_sessions s ON s.id = n.session_id
    JOIN users u ON u.id = n.user_id LEFT JOIN spots p ON p.id = s.spot_id
    LEFT JOIN users a ON a.id = n.actor_id";

fn reminders(c: &Connection, uid: i64) -> Result<(), ApiError> {
    // Une première consultation à J+2 ne produit que le rappel à 48 h.
    c.execute(
        "INSERT OR IGNORE INTO notifications(user_id, session_id, kind, reminder_hours, event_key)
         SELECT s.user_id, s.id, 'health_reminder',
           CASE WHEN s.session_date = date('now', '-1 day') THEN 24 ELSE 48 END,
           'health:' || s.id || ':' || CASE WHEN s.session_date = date('now', '-1 day') THEN 24 ELSE 48 END
         FROM surf_sessions s JOIN users u ON u.id = s.user_id
         WHERE s.user_id = ?1 AND u.health_consent_at IS NOT NULL AND s.health_status IS NULL
           AND s.session_date BETWEEN date('now', '-3 days') AND date('now', '-1 day')",
        [uid],
    )?;
    Ok(())
}

fn unread(c: &Connection, uid: i64) -> Result<i64, ApiError> {
    Ok(c.query_row(&format!("SELECT count(*) {JOINS} WHERE {} AND n.read_at IS NULL", visible()),
        [uid], |r| r.get(0))?)
}

pub fn unread_count(c: &mut Connection, uid: i64) -> Res {
    let tx = db::write_tx(c)?;
    reminders(&tx, uid)?;
    let count = unread(&tx, uid)?;
    tx.commit()?;
    ok(json!({ "unread_count": count }))
}

pub fn list(c: &mut Connection, uid: i64, req: &Req) -> Res {
    let before = req.q::<i64>("before")?.unwrap_or(i64::MAX);
    if before <= 0 { return Err(ApiError::bad("invalid before")); }
    let tx = db::write_tx(c)?;
    reminders(&tx, uid)?;
    let mut items = {
        let mut stmt = tx.prepare(&format!(
            "SELECT n.id, n.kind, n.session_id, n.actor_id, a.display_name, p.name,
                    s.session_date, n.created_at, n.read_at, n.reminder_hours
             {JOINS} WHERE {} AND n.id < ?2 ORDER BY n.id DESC LIMIT {}", visible(), PAGE_SIZE + 1))?;
        let rows = stmt.query_map(params![uid, before], |r| {
            let actor: Option<i64> = r.get(3)?;
            let actor_name: Option<String> = r.get(4)?;
            Ok(json!({
                "id": r.get::<_, i64>(0)?, "kind": r.get::<_, String>(1)?,
                "session_id": r.get::<_, Option<i64>>(2)?,
                "actor": actor.map(|id| json!({"id": id, "display_name": actor_name.unwrap_or_default()})),
                "spot_name": r.get::<_, Option<String>>(5)?, "session_date": r.get::<_, Option<String>>(6)?,
                "created_at": r.get::<_, String>(7)?, "read_at": r.get::<_, Option<String>>(8)?,
                "reminder_hours": r.get::<_, Option<i64>>(9)?,
            }))
        })?;
        rows.collect::<Result<Vec<_>, _>>()?
    };
    let has_more = items.len() > PAGE_SIZE;
    items.truncate(PAGE_SIZE);
    let next = if has_more { items.last().and_then(|v| v["id"].as_i64()) } else { None };
    let count = unread(&tx, uid)?;
    tx.commit()?;
    ok(json!({"items": items, "unread_count": count, "next_before": next}))
}

pub fn mark_read(c: &mut Connection, uid: i64, id: i64) -> Res {
    let tx = db::write_tx(c)?;
    let changed = tx.execute(&format!(
        "UPDATE notifications SET read_at = coalesce(read_at, {NOW}) WHERE id = ?2 AND id IN
         (SELECT n.id {JOINS} WHERE {})", visible()), params![uid, id])?;
    if changed == 0 { return Err(ApiError::not_found("notification")); }
    tx.commit()?;
    no_content()
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct ReadAll { through_id: i64 }

pub fn read_all(c: &mut Connection, uid: i64, req: &Req) -> Res {
    let body: ReadAll = req.json()?;
    if body.through_id <= 0 { return Err(ApiError::bad("invalid through_id")); }
    c.execute(&format!(
        "UPDATE notifications SET read_at = {NOW} WHERE read_at IS NULL AND id <= ?2 AND id IN
         (SELECT n.id {JOINS} WHERE {})", visible()), params![uid, body.through_id])?;
    no_content()
}
