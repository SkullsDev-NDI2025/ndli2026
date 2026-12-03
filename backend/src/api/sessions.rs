//! Sessions de surf : log, correction après coup, feed, déclarations de santé.

use rusqlite::{params, Connection, OptionalExtension, Params};
use serde::{Deserialize, Serialize};
use serde_json::Value;

use super::{spots, validate, views};
use crate::{
    db::{self, NOW},
    http::{created, no_content, ok, ApiError, Req, Res},
};

const PAGE_SIZE: i64 = 20;
const MAX_TAGS: usize = 20;

#[derive(Deserialize, Clone, Copy)]
#[serde(rename_all = "lowercase")]
enum Visibility {
    Public,
    Friends,
    Private,
}

impl Visibility {
    fn as_str(self) -> &'static str {
        match self {
            Self::Public => "public",
            Self::Friends => "friends",
            Self::Private => "private",
        }
    }
}

/// Liste provisoire : à remplacer par le protocole validé par l'association.
#[derive(Deserialize, Serialize, Clone, Copy, PartialEq, Eq, PartialOrd, Ord)]
#[serde(rename_all = "lowercase")]
enum Symptom {
    Gastro,
    Ear,
    Eye,
    Skin,
    Respiratory,
    Fever,
    Other,
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct NewSession {
    /// Par défaut : dernier spot loggé, sinon le favori.
    spot_id: Option<i64>,
    /// Par défaut : aujourd'hui (UTC).
    session_date: Option<String>,
    duration_min: i64,
    water_dirty: Option<bool>,
    crowd: Option<i64>,
    wave_quality: Option<i64>,
    notes: Option<String>,
    visibility: Option<Visibility>,
    #[serde(default)]
    tagged_user_ids: Vec<i64>,
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct UpdateSession {
    spot_id: Option<i64>,
    session_date: Option<String>,
    duration_min: Option<i64>,
    #[serde(default, deserialize_with = "validate::patch")]
    water_dirty: Option<Option<bool>>,
    #[serde(default, deserialize_with = "validate::patch")]
    crowd: Option<Option<i64>>,
    #[serde(default, deserialize_with = "validate::patch")]
    wave_quality: Option<Option<i64>>,
    #[serde(default, deserialize_with = "validate::patch")]
    notes: Option<Option<String>>,
    visibility: Option<Visibility>,
    tagged_user_ids: Option<Vec<i64>>,
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct NewHealthReport {
    symptoms: Vec<Symptom>,
    onset_date: String,
    notes: Option<String>,
}

pub fn create(c: &mut Connection, uid: i64, req: &Req) -> Res {
    let b: NewSession = req.json()?;
    let tx = db::write_tx(c)?;

    let spot_id = match b.spot_id {
        Some(id) => id,
        None => views::last_spot_id(&tx, uid)?
            .or(views::favorite_spot_id(&tx, uid)?)
            .ok_or_else(|| ApiError::bad("spot_id is required (no previous or favorite spot)"))?,
    };
    spots::ensure_exists(&tx, spot_id)?;
    let date = match b.session_date {
        Some(d) => validate::date(&tx, &d, "session_date")?,
        None => validate::today(&tx)?,
    };
    let duration = validate::int_range(b.duration_min, "duration_min", 1, 1440)?;
    let crowd = validate::rating(b.crowd, "crowd")?;
    let waves = validate::rating(b.wave_quality, "wave_quality")?;
    let notes = validate::opt_text(b.notes, "notes", 2000)?;
    let visibility = b.visibility.unwrap_or(Visibility::Friends);

    tx.execute(
        "INSERT INTO surf_sessions
            (user_id, spot_id, session_date, duration_min, water_dirty, crowd, wave_quality, notes, visibility)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9)",
        params![uid, spot_id, date, duration, b.water_dirty, crowd, waves, notes, visibility.as_str()],
    )?;
    let sid = tx.last_insert_rowid();
    set_tags(&tx, uid, sid, &b.tagged_user_ids)?;

    let v = views::session(&tx, sid, uid)?.ok_or_else(ApiError::internal)?;
    tx.commit()?;
    created(v)
}

pub fn get(c: &Connection, uid: i64, sid: i64) -> Res {
    if !views::can_see(c, uid, sid)? {
        return Err(ApiError::not_found("session"));
    }
    ok(views::session(c, sid, uid)?.ok_or_else(|| ApiError::not_found("session"))?)
}

/// Mise à jour partielle. Sert notamment à corriger la qualité de l'eau après coup
/// (ex. maladie survenue après la session) : la date de correction est conservée.
pub fn update(c: &mut Connection, uid: i64, sid: i64, req: &Req) -> Res {
    let b: UpdateSession = req.json()?;
    let tx = db::write_tx(c)?;
    ensure_owner(&tx, uid, sid)?;

    let (mut spot_id, mut date, mut duration, mut water, mut crowd, mut waves, mut notes, mut visibility): (
        i64, String, i64, Option<bool>, Option<i64>, Option<i64>, Option<String>, String,
    ) = tx.query_row(
        "SELECT spot_id, session_date, duration_min, water_dirty, crowd, wave_quality, notes, visibility
         FROM surf_sessions WHERE id = ?1",
        [sid],
        |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?, r.get(3)?, r.get(4)?, r.get(5)?, r.get(6)?, r.get(7)?)),
    )?;
    let mut water_revised = false;

    if let Some(id) = b.spot_id {
        spots::ensure_exists(&tx, id)?;
        spot_id = id;
    }
    if let Some(d) = b.session_date {
        date = validate::date(&tx, &d, "session_date")?;
    }
    if let Some(d) = b.duration_min {
        duration = validate::int_range(d, "duration_min", 1, 1440)?;
    }
    if let Some(w) = b.water_dirty {
        water_revised = w != water;
        water = w;
    }
    if let Some(x) = b.crowd {
        crowd = validate::rating(x, "crowd")?;
    }
    if let Some(x) = b.wave_quality {
        waves = validate::rating(x, "wave_quality")?;
    }
    if let Some(n) = b.notes {
        notes = validate::opt_text(n, "notes", 2000)?;
    }
    if let Some(v) = b.visibility {
        visibility = v.as_str().to_owned();
    }

    tx.execute(
        &format!(
            "UPDATE surf_sessions SET
                spot_id = ?2, session_date = ?3, duration_min = ?4, water_dirty = ?5, crowd = ?6,
                wave_quality = ?7, notes = ?8, visibility = ?9, updated_at = {NOW},
                water_dirty_revised_at = CASE WHEN ?10 THEN {NOW} ELSE water_dirty_revised_at END
             WHERE id = ?1"
        ),
        params![sid, spot_id, date, duration, water, crowd, waves, notes, visibility, water_revised],
    )?;
    if let Some(ids) = &b.tagged_user_ids {
        set_tags(&tx, uid, sid, ids)?;
    }

    let v = views::session(&tx, sid, uid)?.ok_or_else(ApiError::internal)?;
    tx.commit()?;
    ok(v)
}

pub fn delete(c: &mut Connection, uid: i64, sid: i64) -> Res {
    ensure_owner(c, uid, sid)?;
    c.execute("DELETE FROM surf_sessions WHERE id = ?1", [sid])?;
    no_content()
}

/// GET /feed?before=<id> : mes sessions, celles des gens que je suis et celles où je suis tagué.
pub fn feed(c: &Connection, uid: i64, req: &Req) -> Res {
    let before = req.q::<i64>("before")?.unwrap_or(i64::MAX);
    let sql = format!(
        "SELECT s.id FROM surf_sessions s
         WHERE s.id < ?2
           AND (s.user_id = ?1
                OR s.user_id IN (SELECT followee_id FROM follows WHERE follower_id = ?1)
                OR EXISTS (SELECT 1 FROM session_tags t WHERE t.session_id = s.id AND t.user_id = ?1))
           AND {}
         ORDER BY s.id DESC LIMIT {PAGE_SIZE}",
        views::VISIBLE
    );
    list(c, &sql, params![uid, before], uid)
}

/// GET /users/:id/sessions?before=<id>
pub fn of_user(c: &Connection, uid: i64, target: i64, req: &Req) -> Res {
    let before = req.q::<i64>("before")?.unwrap_or(i64::MAX);
    let sql = format!(
        "SELECT s.id FROM surf_sessions s
         WHERE s.user_id = ?3 AND s.id < ?2 AND {}
         ORDER BY s.id DESC LIMIT {PAGE_SIZE}",
        views::VISIBLE
    );
    list(c, &sql, params![uid, before, target], uid)
}

pub fn report_health(c: &mut Connection, uid: i64, sid: i64, req: &Req) -> Res {
    let b: NewHealthReport = req.json()?;
    let tx = db::write_tx(c)?;
    ensure_owner(&tx, uid, sid)?;

    let consent: bool =
        tx.query_row("SELECT health_consent_at IS NOT NULL FROM users WHERE id = ?1", [uid], |r| r.get(0))?;
    if !consent {
        return Err(ApiError::new(403, "health data consent required (PATCH /me {\"health_consent\": true})"));
    }

    let mut symptoms = b.symptoms;
    symptoms.sort();
    symptoms.dedup();
    validate::ensure(!symptoms.is_empty(), "symptoms must not be empty")?;
    let onset = validate::date(&tx, &b.onset_date, "onset_date")?;
    let session_date: String =
        tx.query_row("SELECT session_date FROM surf_sessions WHERE id = ?1", [sid], |r| r.get(0))?;
    validate::ensure(onset >= session_date, "onset_date must not be before the session date")?;
    let notes = validate::opt_text(b.notes, "notes", 2000)?;

    tx.execute(
        "INSERT INTO health_reports (session_id, user_id, symptoms, onset_date, notes) VALUES (?1, ?2, ?3, ?4, ?5)",
        params![sid, uid, serde_json::to_string(&symptoms).map_err(|_| ApiError::internal())?, onset, notes],
    )?;
    let v = views::session(&tx, sid, uid)?.ok_or_else(ApiError::internal)?;
    tx.commit()?;
    created(v)
}

/// 404 si la session est invisible pour l'utilisateur, 403 s'il la voit sans en être propriétaire.
fn ensure_owner(c: &Connection, uid: i64, sid: i64) -> Result<(), ApiError> {
    let owner: Option<i64> = c
        .query_row("SELECT user_id FROM surf_sessions WHERE id = ?1", [sid], |r| r.get(0))
        .optional()?;
    match owner {
        Some(o) if o == uid => Ok(()),
        Some(_) if views::can_see(c, uid, sid)? => Err(ApiError::new(403, "not your session")),
        _ => Err(ApiError::not_found("session")),
    }
}

/// Remplace les tags d'une session. On ne peut taguer que ses amis (suivi mutuel).
fn set_tags(c: &Connection, uid: i64, sid: i64, ids: &[i64]) -> Result<(), ApiError> {
    validate::ensure(ids.len() <= MAX_TAGS, format!("at most {MAX_TAGS} tagged users"))?;
    c.execute("DELETE FROM session_tags WHERE session_id = ?1", [sid])?;
    for &id in ids {
        validate::ensure(views::are_friends(c, uid, id)?, format!("user {id} is not your friend"))?;
        c.execute("INSERT OR IGNORE INTO session_tags (session_id, user_id) VALUES (?1, ?2)", [sid, id])?;
    }
    Ok(())
}

fn list<P: Params>(c: &Connection, sql: &str, p: P, viewer: i64) -> Res {
    let ids: Vec<i64> = c.prepare_cached(sql)?.query_map(p, |r| r.get(0))?.collect::<Result<_, _>>()?;
    let mut out = Vec::with_capacity(ids.len());
    for id in ids {
        if let Some(v) = views::session(c, id, viewer)? {
            out.push(v);
        }
    }
    ok(Value::Array(out))
}
