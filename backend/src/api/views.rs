//! Représentations JSON renvoyées par l'API, et règles de visibilité.

use rusqlite::{Connection, OptionalExtension, Result};
use serde_json::{json, Value};

/// Prédicat SQL : le viewer (?1) peut voir la session `s`.
/// Propriétaire, session publique, session "friends" entre amis (suivi mutuel), ou viewer tagué.
pub const VISIBLE: &str = "(s.user_id = ?1
    OR s.visibility = 'public'
    OR (s.visibility = 'friends'
        AND EXISTS (SELECT 1 FROM follows WHERE follower_id = ?1 AND followee_id = s.user_id)
        AND EXISTS (SELECT 1 FROM follows WHERE follower_id = s.user_id AND followee_id = ?1))
    OR EXISTS (SELECT 1 FROM session_tags t WHERE t.session_id = s.id AND t.user_id = ?1))";

pub fn can_see(c: &Connection, viewer: i64, sid: i64) -> Result<bool> {
    let sql = format!("SELECT EXISTS (SELECT 1 FROM surf_sessions s WHERE s.id = ?2 AND {VISIBLE})");
    c.prepare_cached(&sql)?.query_row([viewer, sid], |r| r.get(0))
}

pub fn are_friends(c: &Connection, a: i64, b: i64) -> Result<bool> {
    c.prepare_cached(
        "SELECT EXISTS (SELECT 1 FROM follows WHERE follower_id = ?1 AND followee_id = ?2)
            AND EXISTS (SELECT 1 FROM follows WHERE follower_id = ?2 AND followee_id = ?1)",
    )?
    .query_row([a, b], |r| r.get(0))
}

pub fn spot(c: &Connection, id: i64) -> Result<Option<Value>> {
    c.prepare_cached("SELECT name, country, lat, lon FROM spots WHERE id = ?1")?
        .query_row([id], |r| {
            Ok(json!({
                "id": id,
                "name": r.get::<_, String>(0)?,
                "country": r.get::<_, String>(1)?,
                "lat": r.get::<_, f64>(2)?,
                "lon": r.get::<_, f64>(3)?,
            }))
        })
        .optional()
}

fn spot_or_null(c: &Connection, id: Option<i64>) -> Result<Value> {
    Ok(match id {
        Some(id) => spot(c, id)?.unwrap_or(Value::Null),
        None => Value::Null,
    })
}

pub fn last_spot_id(c: &Connection, uid: i64) -> Result<Option<i64>> {
    c.prepare_cached("SELECT spot_id FROM surf_sessions WHERE user_id = ?1 ORDER BY id DESC LIMIT 1")?
        .query_row([uid], |r| r.get(0))
        .optional()
}

pub fn favorite_spot_id(c: &Connection, uid: i64) -> Result<Option<i64>> {
    c.query_row("SELECT favorite_spot_id FROM users WHERE id = ?1", [uid], |r| r.get(0))
}

/// Profil complet de l'utilisateur connecté.
pub fn me(c: &Connection, uid: i64) -> Result<Value> {
    let (email, name, fav, consent, created): (String, String, Option<i64>, Option<String>, String) = c
        .query_row(
            "SELECT email, display_name, favorite_spot_id, health_consent_at, created_at FROM users WHERE id = ?1",
            [uid],
            |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?, r.get(3)?, r.get(4)?)),
        )?;
    Ok(json!({
        "id": uid,
        "email": email,
        "display_name": name,
        "favorite_spot": spot_or_null(c, fav)?,
        "last_spot": spot_or_null(c, last_spot_id(c, uid)?)?,
        "health_consent": consent.is_some(),
        "created_at": created,
    }))
}

/// Profil public d'un utilisateur vu par `viewer`.
pub fn user(c: &Connection, uid: i64, viewer: i64) -> Result<Option<Value>> {
    c.prepare_cached(
        "SELECT display_name,
                EXISTS (SELECT 1 FROM follows WHERE follower_id = ?2 AND followee_id = ?1),
                EXISTS (SELECT 1 FROM follows WHERE follower_id = ?1 AND followee_id = ?2)
         FROM users WHERE id = ?1",
    )?
    .query_row([uid, viewer], |r| {
        Ok(json!({
            "id": uid,
            "display_name": r.get::<_, String>(0)?,
            "i_follow": r.get::<_, bool>(1)?,
            "follows_me": r.get::<_, bool>(2)?,
        }))
    })
    .optional()
}

/// Session vue par `viewer` (ne vérifie PAS la visibilité : voir `can_see`).
/// Les données de santé ne sont incluses que pour le propriétaire.
pub fn session(c: &Connection, sid: i64, viewer: i64) -> Result<Option<Value>> {
    let row = c
        .prepare_cached(
            "SELECT s.user_id, u.display_name, s.spot_id, s.session_date, s.duration_min, s.water_dirty,
                    s.crowd, s.wave_quality, s.notes, s.visibility, s.water_dirty_revised_at,
                    s.created_at, s.updated_at
             FROM surf_sessions s JOIN users u ON u.id = s.user_id
             WHERE s.id = ?1",
        )?
        .query_row([sid], |r| {
            let owner: i64 = r.get(0)?;
            Ok((
                owner,
                r.get::<_, i64>(2)?,
                r.get::<_, Option<String>>(10)?,
                json!({
                    "id": sid,
                    "user": { "id": owner, "display_name": r.get::<_, String>(1)? },
                    "session_date": r.get::<_, String>(3)?,
                    "duration_min": r.get::<_, i64>(4)?,
                    "water_dirty": r.get::<_, Option<bool>>(5)?,
                    "crowd": r.get::<_, Option<i64>>(6)?,
                    "wave_quality": r.get::<_, Option<i64>>(7)?,
                    "notes": r.get::<_, Option<String>>(8)?,
                    "visibility": r.get::<_, String>(9)?,
                    "created_at": r.get::<_, String>(11)?,
                    "updated_at": r.get::<_, String>(12)?,
                }),
            ))
        })
        .optional()?;
    let Some((owner, spot_id, revised_at, mut v)) = row else { return Ok(None) };

    v["spot"] = spot_or_null(c, Some(spot_id))?;
    v["tagged"] = Value::Array(
        c.prepare_cached(
            "SELECT u.id, u.display_name FROM session_tags t JOIN users u ON u.id = t.user_id
             WHERE t.session_id = ?1 ORDER BY u.display_name",
        )?
        .query_map([sid], |r| {
            Ok(json!({ "id": r.get::<_, i64>(0)?, "display_name": r.get::<_, String>(1)? }))
        })?
        .collect::<Result<_>>()?,
    );

    if owner == viewer {
        v["water_dirty_revised_at"] = json!(revised_at);
        v["health_reports"] = Value::Array(
            c.prepare_cached(
                "SELECT id, symptoms, onset_date, notes, created_at FROM health_reports
                 WHERE session_id = ?1 ORDER BY id",
            )?
            .query_map([sid], |r| {
                let symptoms: String = r.get(1)?;
                Ok(json!({
                    "id": r.get::<_, i64>(0)?,
                    "symptoms": serde_json::from_str::<Value>(&symptoms).unwrap_or(Value::Null),
                    "onset_date": r.get::<_, String>(2)?,
                    "notes": r.get::<_, Option<String>>(3)?,
                    "created_at": r.get::<_, String>(4)?,
                }))
            })?
            .collect::<Result<_>>()?,
        );
    }
    Ok(Some(v))
}
