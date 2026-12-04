//! Représentations JSON renvoyées par l'API, et règles de visibilité.

use rusqlite::{Connection, OptionalExtension, Result, Row};
use serde_json::{json, Map, Value};

/// Fragment SQL : la session `s` est visible de tous, même sans compte.
/// Session `public`, ou session `friends` d'un compte public. Une session `private` ne l'est jamais.
macro_rules! public_sql {
    () => {
        "(s.visibility = 'public'
          OR (s.visibility = 'friends'
              AND EXISTS (SELECT 1 FROM users pu WHERE pu.id = s.user_id AND pu.public_profile_at IS NOT NULL)))"
    };
}

/// Prédicat SQL : la session `s` est visible sans compte (version terminal).
pub const PUBLIC: &str = public_sql!();

/// Prédicat SQL : le viewer (?1) peut voir la session `s`.
/// Propriétaire, session publique (ou d'un compte public), session "friends" entre amis
/// (suivi mutuel), ou viewer tagué.
pub const VISIBLE: &str = concat!(
    "(s.user_id = ?1
    OR ",
    public_sql!(),
    "
    OR (s.visibility = 'friends'
        AND EXISTS (SELECT 1 FROM follows WHERE follower_id = ?1 AND followee_id = s.user_id)
        AND EXISTS (SELECT 1 FROM follows WHERE follower_id = s.user_id AND followee_id = ?1))
    OR EXISTS (SELECT 1 FROM session_tags t WHERE t.session_id = s.id AND t.user_id = ?1))"
);

pub fn is_public(c: &Connection, sid: i64) -> Result<bool> {
    let sql = format!("SELECT EXISTS (SELECT 1 FROM surf_sessions s WHERE s.id = ?1 AND {PUBLIC})");
    c.prepare_cached(&sql)?.query_row([sid], |r| r.get(0))
}

/// Colonnes des conditions relevées pendant la session (même nom côté JSON).
pub const CONDITIONS: [&str; 7] = [
    "swell_height_m",
    "swell_period_s",
    "swell_direction_deg",
    "wind_speed_kmh",
    "wind_direction_deg",
    "water_temp_c",
    "air_temp_c",
];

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
    c.prepare_cached("SELECT name, region, country, lat, lon, osm_ref FROM spots WHERE id = ?1")?
        .query_row([id], |r| {
            Ok(json!({
                "id": id,
                "name": r.get::<_, String>(0)?,
                "region": r.get::<_, Option<String>>(1)?,
                "country": r.get::<_, String>(2)?,
                "lat": r.get::<_, f64>(3)?,
                "lon": r.get::<_, f64>(4)?,
                // Spot issu d'OpenStreetMap ("way/123") : attribution ODbL à afficher.
                "osm_ref": r.get::<_, Option<String>>(5)?,
            }))
        })
        .optional()
}

pub fn spot_or_null(c: &Connection, id: Option<i64>) -> Result<Value> {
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
    let (share_sessions, onboarding_completed, public_profile): (bool, bool, bool) = c.query_row(
        "SELECT sessions_shared_at IS NOT NULL, onboarding_completed_at IS NOT NULL, public_profile_at IS NOT NULL
         FROM users WHERE id = ?1",
        [uid],
        |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?)),
    )?;
    Ok(json!({
        "id": uid,
        "email": email,
        "display_name": name,
        "favorite_spot": spot_or_null(c, fav)?,
        "last_spot": spot_or_null(c, last_spot_id(c, uid)?)?,
        "health_consent": consent.is_some(),
        "share_sessions": share_sessions,
        "public_profile": public_profile,
        "onboarding_completed": onboarding_completed,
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

/// Shakas d'une session : total (comptes + version terminal), celui du viewer,
/// les 3 plus récents (pour "Tom, Inès et Hugo").
pub fn shakas(c: &Connection, sid: i64, viewer: i64) -> Result<Value> {
    let (count, mine): (i64, bool) = c
        .prepare_cached("SELECT count(*), coalesce(max(user_id = ?2), 0) FROM shakas WHERE session_id = ?1")?
        .query_row([sid, viewer], |r| Ok((r.get(0)?, r.get(1)?)))?;
    let terminal: i64 = c
        .prepare_cached("SELECT count(*) FROM terminal_shakas WHERE session_id = ?1")?
        .query_row([sid], |r| r.get(0))?;
    let recent: Vec<Value> = c
        .prepare_cached(
            "SELECT u.id, u.display_name FROM shakas k JOIN users u ON u.id = k.user_id
             WHERE k.session_id = ?1 ORDER BY k.created_at DESC LIMIT 3",
        )?
        .query_map([sid], |r| Ok(json!({ "id": r.get::<_, i64>(0)?, "display_name": r.get::<_, String>(1)? })))?
        .collect::<Result<_>>()?;
    Ok(json!({ "count": count + terminal, "mine": mine, "recent": recent, "terminal": terminal }))
}

fn conditions(r: &Row) -> Result<Value> {
    let mut m = Map::new();
    let mut any = false;
    for k in CONDITIONS {
        let v: Option<f64> = r.get(k)?;
        any |= v.is_some();
        m.insert(k.into(), json!(v));
    }
    Ok(if any { Value::Object(m) } else { Value::Null })
}

/// Session vue par `viewer` (ne vérifie PAS la visibilité : voir `can_see`).
/// Qualité de l'eau et santé ne sont incluses que pour le propriétaire.
pub fn session(c: &Connection, sid: i64, viewer: i64) -> Result<Option<Value>> {
    let row = c
        .prepare_cached(
            "SELECT s.*, u.display_name AS user_name
             FROM surf_sessions s JOIN users u ON u.id = s.user_id WHERE s.id = ?1",
        )?
        .query_row([sid], |r| {
            let owner: i64 = r.get("user_id")?;
            let mut v = json!({
                "id": sid,
                "user": { "id": owner, "display_name": r.get::<_, String>("user_name")? },
                "title": r.get::<_, Option<String>>("title")?,
                "session_date": r.get::<_, String>("session_date")?,
                "start_time": r.get::<_, Option<String>>("start_time")?,
                "duration_min": r.get::<_, i64>("duration_min")?,
                "notes": r.get::<_, Option<String>>("notes")?,
                "crowd": r.get::<_, Option<String>>("crowd")?,
                "wave_quality": r.get::<_, Option<i64>>("wave_quality")?,
                "conditions": conditions(r)?,
                "visibility": r.get::<_, String>("visibility")?,
                "created_at": r.get::<_, String>("created_at")?,
                "updated_at": r.get::<_, String>("updated_at")?,
            });
            if owner == viewer {
                v["water_dirty"] = json!(r.get::<_, Option<bool>>("water_dirty")?);
                v["water_dirty_revised_at"] = json!(r.get::<_, Option<String>>("water_dirty_revised_at")?);
                v["health_status"] = json!(r.get::<_, Option<String>>("health_status")?);
                v["health_checked_at"] = json!(r.get::<_, Option<String>>("health_checked_at")?);
            }
            Ok((owner, r.get::<_, i64>("spot_id")?, v))
        })
        .optional()?;
    let Some((owner, spot_id, mut v)) = row else { return Ok(None) };

    v["spot"] = spot_or_null(c, Some(spot_id))?;
    v["tagged"] = Value::Array(
        c.prepare_cached(
            "SELECT u.id, u.display_name FROM session_tags t JOIN users u ON u.id = t.user_id
             WHERE t.session_id = ?1 ORDER BY u.display_name",
        )?
        .query_map([sid], |r| Ok(json!({ "id": r.get::<_, i64>(0)?, "display_name": r.get::<_, String>(1)? })))?
        .collect::<Result<_>>()?,
    );
    v["shakas"] = shakas(c, sid, viewer)?;
    v["comment_count"] = json!(c
        .prepare_cached("SELECT count(*) FROM comments WHERE session_id = ?1")?
        .query_row([sid], |r| r.get::<_, i64>(0))?);

    if owner == viewer {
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
