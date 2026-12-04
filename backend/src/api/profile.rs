//! Profil de l'utilisateur connecté.

use rusqlite::{params, Connection};
use serde::Deserialize;
use serde_json::json;

use super::{spots, validate, views};
use crate::{
    db::{self, NOW},
    http::{no_content, ok, ApiError, Req, Res},
};

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct UpdateMe {
    display_name: Option<String>,
    /// `null` retire le spot favori.
    #[serde(default, deserialize_with = "validate::patch")]
    favorite_spot_id: Option<Option<i64>>,
    health_consent: Option<bool>,
    share_sessions: Option<bool>,
    public_profile: Option<bool>,
    onboarding_completed: Option<bool>,
}

pub fn get(c: &Connection, uid: i64) -> Res {
    ok(views::me(c, uid)?)
}

pub fn update(c: &mut Connection, uid: i64, req: &Req) -> Res {
    let b: UpdateMe = req.json()?;
    let tx = db::write_tx(c)?;

    if let Some(name) = b.display_name {
        let name = validate::text(&name, "display_name", 1, 50)?;
        tx.execute("UPDATE users SET display_name = ?2 WHERE id = ?1", params![uid, name])?;
    }
    if let Some(fav) = b.favorite_spot_id {
        if let Some(id) = fav {
            spots::ensure_exists(&tx, id)?;
        }
        tx.execute("UPDATE users SET favorite_spot_id = ?2 WHERE id = ?1", params![uid, fav])?;
    }
    match b.health_consent {
        Some(true) => tx.execute(
            &format!("UPDATE users SET health_consent_at = coalesce(health_consent_at, {NOW}) WHERE id = ?1"),
            [uid],
        )?,
        Some(false) => tx.execute("UPDATE users SET health_consent_at = NULL WHERE id = ?1", [uid])?,
        None => 0,
    };
    match b.share_sessions {
        Some(true) => tx.execute(
            &format!("UPDATE users SET sessions_shared_at = coalesce(sessions_shared_at, {NOW}) WHERE id = ?1"),
            [uid],
        )?,
        Some(false) => tx.execute("UPDATE users SET sessions_shared_at = NULL WHERE id = ?1", [uid])?,
        None => 0,
    };
    if let Some(public) = b.public_profile {
        tx.execute(
            &format!("UPDATE users SET public_profile_at = CASE WHEN ?2 THEN coalesce(public_profile_at, {NOW}) END WHERE id = ?1"),
            params![uid, public],
        )?;
    }
    if let Some(completed) = b.onboarding_completed {
        if completed && views::favorite_spot_id(&tx, uid)?.is_none() {
            return Err(ApiError::bad("favorite spot required to complete onboarding"));
        }
        tx.execute(
            &format!("UPDATE users SET onboarding_completed_at = CASE WHEN ?2 THEN coalesce(onboarding_completed_at, {NOW}) END WHERE id = ?1"),
            params![uid, completed],
        )?;
    }

    let me = views::me(&tx, uid)?;
    tx.commit()?;
    ok(me)
}

/// GET /me/stats?year=YYYY : "Ta saison" du Profil (année en cours par défaut).
pub fn stats(c: &Connection, uid: i64, req: &Req) -> Res {
    let year = match req.q::<i32>("year")? {
        Some(y) => validate::int_range(y.into(), "year", 1970, 9999)?,
        None => c.query_row("SELECT CAST(strftime('%Y', 'now') AS INTEGER)", [], |r| r.get(0))?,
    };
    let y = format!("{year:04}");

    let (sessions, minutes, spots): (i64, i64, i64) = c.query_row(
        "SELECT count(*), coalesce(sum(duration_min), 0), count(DISTINCT spot_id)
         FROM surf_sessions WHERE user_id = ?1 AND substr(session_date, 1, 4) = ?2",
        params![uid, y],
        |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?)),
    )?;

    let mut by_month = [0i64; 12];
    let mut stmt = c.prepare_cached(
        "SELECT CAST(substr(session_date, 6, 2) AS INTEGER), count(*)
         FROM surf_sessions WHERE user_id = ?1 AND substr(session_date, 1, 4) = ?2 GROUP BY 1",
    )?;
    for row in stmt.query_map(params![uid, y], |r| Ok((r.get::<_, i64>(0)?, r.get::<_, i64>(1)?)))? {
        let (m, n) = row?;
        if (1..=12).contains(&m) {
            by_month[(m - 1) as usize] = n;
        }
    }

    let mut top_spots = Vec::new();
    let mut stmt = c.prepare_cached(
        "SELECT spot_id, count(*) AS n FROM surf_sessions
         WHERE user_id = ?1 AND substr(session_date, 1, 4) = ?2
         GROUP BY spot_id ORDER BY n DESC, max(session_date) DESC LIMIT 5",
    )?;
    for row in stmt.query_map(params![uid, y], |r| Ok((r.get::<_, i64>(0)?, r.get::<_, i64>(1)?)))? {
        let (spot_id, n) = row?;
        top_spots.push(json!({ "spot": views::spot_or_null(c, Some(spot_id))?, "sessions": n }));
    }

    ok(json!({
        "year": year,
        "sessions": sessions,
        "minutes": minutes,
        "spots": spots,
        "by_month": by_month,
        "top_spots": top_spots,
    }))
}

/// Droit à l'effacement (RGPD) : supprime le compte et, en cascade, sessions et données de santé.
pub fn delete(c: &mut Connection, uid: i64) -> Res {
    c.execute("DELETE FROM users WHERE id = ?1", [uid])?;
    no_content()
}
