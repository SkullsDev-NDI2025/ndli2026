//! Sessions de surf : log, correction après coup, feed, suivi santé.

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
const NOTES_MAX: usize = 2000;
const TITLE_MAX: usize = 80;
/// Le suivi santé est proposé pour les sessions datant d'1 à 3 jours.
const HEALTH_CHECK_WINDOW: (&str, &str) = ("-3 days", "-1 day");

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

/// Affluence, comme dans la maquette : Calme / Ça va / Bondé.
#[derive(Deserialize, Clone, Copy)]
#[serde(rename_all = "lowercase")]
enum Crowd {
    Calm,
    Ok,
    Crowded,
}

impl Crowd {
    fn as_str(self) -> &'static str {
        match self {
            Self::Calm => "calm",
            Self::Ok => "ok",
            Self::Crowded => "crowded",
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

/// Conditions relevées par l'app (Open-Meteo) au moment du log. Toutes facultatives.
#[derive(Deserialize, Default)]
#[serde(deny_unknown_fields)]
struct Conditions {
    swell_height_m: Option<f64>,
    swell_period_s: Option<f64>,
    swell_direction_deg: Option<f64>,
    wind_speed_kmh: Option<f64>,
    wind_direction_deg: Option<f64>,
    water_temp_c: Option<f64>,
    air_temp_c: Option<f64>,
}

impl Conditions {
    /// Valeurs validées, dans l'ordre de `views::CONDITIONS`.
    fn values(&self) -> Result<[Option<f64>; 7], ApiError> {
        let v = [
            (self.swell_height_m, 0.0, 30.0),
            (self.swell_period_s, 0.0, 30.0),
            (self.swell_direction_deg, 0.0, 360.0),
            (self.wind_speed_kmh, 0.0, 300.0),
            (self.wind_direction_deg, 0.0, 360.0),
            (self.water_temp_c, -2.0, 40.0),
            (self.air_temp_c, -50.0, 60.0),
        ];
        let mut out = [None; 7];
        for (i, (x, min, max)) in v.into_iter().enumerate() {
            if let Some(x) = x {
                validate::ensure(
                    (min..=max).contains(&x),
                    format!("conditions.{} must be between {min} and {max}", views::CONDITIONS[i]),
                )?;
            }
            out[i] = x;
        }
        Ok(out)
    }
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct NewSession {
    /// Par défaut : dernier spot loggé, sinon le favori.
    spot_id: Option<i64>,
    /// Par défaut : aujourd'hui (UTC).
    session_date: Option<String>,
    /// Heure locale de début, "HH:MM".
    start_time: Option<String>,
    duration_min: i64,
    title: Option<String>,
    notes: Option<String>,
    crowd: Option<Crowd>,
    wave_quality: Option<i64>,
    water_dirty: Option<bool>,
    conditions: Option<Conditions>,
    visibility: Option<Visibility>,
    #[serde(default)]
    tagged_user_ids: Vec<i64>,
}

/// Mise à jour partielle : champ absent = inchangé, `null` = effacé.
#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct UpdateSession {
    spot_id: Option<i64>,
    session_date: Option<String>,
    #[serde(default, deserialize_with = "validate::patch")]
    start_time: Option<Option<String>>,
    duration_min: Option<i64>,
    #[serde(default, deserialize_with = "validate::patch")]
    title: Option<Option<String>>,
    #[serde(default, deserialize_with = "validate::patch")]
    notes: Option<Option<String>>,
    #[serde(default, deserialize_with = "validate::patch")]
    crowd: Option<Option<Crowd>>,
    #[serde(default, deserialize_with = "validate::patch")]
    wave_quality: Option<Option<i64>>,
    #[serde(default, deserialize_with = "validate::patch")]
    water_dirty: Option<Option<bool>>,
    #[serde(default, deserialize_with = "validate::patch")]
    conditions: Option<Option<Conditions>>,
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

#[derive(Deserialize)]
#[serde(rename_all = "lowercase")]
enum HealthAnswer {
    /// "Tout va bien" : les symptômes passent par /health-reports.
    Ok,
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct HealthCheck {
    #[allow(dead_code)]
    status: HealthAnswer,
}

/// Colonnes modifiables d'une session.
struct Fields {
    spot_id: i64,
    session_date: String,
    start_time: Option<String>,
    duration_min: i64,
    title: Option<String>,
    notes: Option<String>,
    crowd: Option<String>,
    wave_quality: Option<i64>,
    water_dirty: Option<bool>,
    conditions: [Option<f64>; 7],
    visibility: String,
}

impl Fields {
    fn load(c: &Connection, sid: i64) -> Result<Self, ApiError> {
        Ok(c.query_row("SELECT * FROM surf_sessions WHERE id = ?1", [sid], |r| {
            let mut conditions = [None; 7];
            for (i, k) in views::CONDITIONS.iter().enumerate() {
                conditions[i] = r.get(*k)?;
            }
            Ok(Self {
                spot_id: r.get("spot_id")?,
                session_date: r.get("session_date")?,
                start_time: r.get("start_time")?,
                duration_min: r.get("duration_min")?,
                title: r.get("title")?,
                notes: r.get("notes")?,
                crowd: r.get("crowd")?,
                wave_quality: r.get("wave_quality")?,
                water_dirty: r.get("water_dirty")?,
                conditions,
                visibility: r.get("visibility")?,
            })
        })?)
    }

    fn insert(&self, c: &Connection, uid: i64) -> Result<i64, ApiError> {
        let k = &self.conditions;
        c.execute(
            "INSERT INTO surf_sessions
                (user_id, spot_id, session_date, start_time, duration_min, title, notes, crowd,
                 wave_quality, water_dirty, visibility, swell_height_m, swell_period_s,
                 swell_direction_deg, wind_speed_kmh, wind_direction_deg, water_temp_c, air_temp_c)
             VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?13, ?14, ?15, ?16, ?17, ?18)",
            params![
                uid, self.spot_id, self.session_date, self.start_time, self.duration_min, self.title,
                self.notes, self.crowd, self.wave_quality, self.water_dirty, self.visibility,
                k[0], k[1], k[2], k[3], k[4], k[5], k[6]
            ],
        )?;
        Ok(c.last_insert_rowid())
    }

    fn save(&self, c: &Connection, sid: i64, water_revised: bool) -> Result<(), ApiError> {
        let k = &self.conditions;
        c.execute(
            &format!(
                "UPDATE surf_sessions SET
                    spot_id = ?2, session_date = ?3, start_time = ?4, duration_min = ?5, title = ?6,
                    notes = ?7, crowd = ?8, wave_quality = ?9, water_dirty = ?10, visibility = ?11,
                    swell_height_m = ?12, swell_period_s = ?13, swell_direction_deg = ?14,
                    wind_speed_kmh = ?15, wind_direction_deg = ?16, water_temp_c = ?17, air_temp_c = ?18,
                    water_dirty_revised_at = CASE WHEN ?19 THEN {NOW} ELSE water_dirty_revised_at END,
                    updated_at = {NOW}
                 WHERE id = ?1"
            ),
            params![
                sid, self.spot_id, self.session_date, self.start_time, self.duration_min, self.title,
                self.notes, self.crowd, self.wave_quality, self.water_dirty, self.visibility,
                k[0], k[1], k[2], k[3], k[4], k[5], k[6], water_revised
            ],
        )?;
        Ok(())
    }
}

fn prepare_create(c: &Connection, uid: i64, req: &Req) -> Result<(Fields, Vec<i64>), ApiError> {
    let b: NewSession = req.json()?;

    let spot_id = match b.spot_id {
        Some(id) => id,
        None => views::last_spot_id(c, uid)?
            .or(views::favorite_spot_id(c, uid)?)
            .ok_or_else(|| ApiError::bad("spot_id is required (no previous or favorite spot)"))?,
    };
    spots::ensure_exists(c, spot_id)?;

    let fields = Fields {
        spot_id,
        session_date: match b.session_date {
            Some(d) => validate::date(c, &d, "session_date")?,
            None => validate::today(c)?,
        },
        start_time: b.start_time.as_deref().map(validate::time).transpose()?,
        duration_min: validate::int_range(b.duration_min, "duration_min", 1, 1440)?,
        title: validate::opt_text(b.title, "title", TITLE_MAX)?,
        notes: validate::opt_text(b.notes, "notes", NOTES_MAX)?,
        crowd: b.crowd.map(|x| x.as_str().to_owned()),
        wave_quality: validate::rating(b.wave_quality, "wave_quality")?,
        water_dirty: b.water_dirty,
        conditions: b.conditions.unwrap_or_default().values()?,
        visibility: b.visibility.unwrap_or(Visibility::Friends).as_str().to_owned(),
    };
    validate::ensure(b.tagged_user_ids.len() <= MAX_TAGS, "too many tagged users")?;
    for &id in &b.tagged_user_ids {
        validate::ensure(views::are_friends(c, uid, id)?, "tagged user is not your friend")?;
    }
    Ok((fields, b.tagged_user_ids))
}

/// Même validation que l'ajout, sans écriture (préparation MCP).
pub fn preview_create(c: &Connection, uid: i64, req: &Req) -> Result<Value, ApiError> {
    let (f, _) = prepare_create(c, uid, req)?;
    Ok(serde_json::json!({
        "spot": views::spot_or_null(c, Some(f.spot_id))?,
        "session": {"spot_id": f.spot_id, "session_date": f.session_date, "start_time": f.start_time,
            "duration_min": f.duration_min, "title": f.title, "notes": f.notes,
            "wave_quality": f.wave_quality, "crowd": f.crowd, "visibility": f.visibility}
    }))
}

/// Appelé uniquement dans une transaction d'écriture du demandeur.
pub fn create_in_transaction(c: &rusqlite::Transaction<'_>, uid: i64, req: &Req) -> Res {
    let (fields, tags) = prepare_create(c, uid, req)?;
    let sid = fields.insert(c, uid)?;
    set_tags(c, uid, sid, &tags)?;
    created(views::session(c, sid, uid)?.ok_or_else(ApiError::internal)?)
}

pub fn create(c: &mut Connection, uid: i64, req: &Req) -> Res {
    let tx = db::write_tx(c)?;
    let result = create_in_transaction(&tx, uid, req)?;
    tx.commit()?;
    Ok(result)
}

pub fn get(c: &Connection, uid: i64, sid: i64) -> Res {
    ensure_visible(c, uid, sid)?;
    ok(views::session(c, sid, uid)?.ok_or_else(|| ApiError::not_found("session"))?)
}

/// Sert aussi au rapport de spot envoyé "plus tard" et à la correction de la qualité
/// de l'eau après coup (la date de correction est conservée pour les stats).
pub fn update(c: &mut Connection, uid: i64, sid: i64, req: &Req) -> Res {
    let b: UpdateSession = req.json()?;
    let tx = db::write_tx(c)?;
    ensure_owner(&tx, uid, sid)?;
    let mut f = Fields::load(&tx, sid)?;
    let mut water_revised = false;

    if let Some(id) = b.spot_id {
        spots::ensure_exists(&tx, id)?;
        f.spot_id = id;
    }
    if let Some(d) = b.session_date {
        f.session_date = validate::date(&tx, &d, "session_date")?;
    }
    if let Some(t) = b.start_time {
        f.start_time = t.as_deref().map(validate::time).transpose()?;
    }
    if let Some(d) = b.duration_min {
        f.duration_min = validate::int_range(d, "duration_min", 1, 1440)?;
    }
    if let Some(t) = b.title {
        f.title = validate::opt_text(t, "title", TITLE_MAX)?;
    }
    if let Some(n) = b.notes {
        f.notes = validate::opt_text(n, "notes", NOTES_MAX)?;
    }
    if let Some(x) = b.crowd {
        f.crowd = x.map(|x| x.as_str().to_owned());
    }
    if let Some(x) = b.wave_quality {
        f.wave_quality = validate::rating(x, "wave_quality")?;
    }
    if let Some(w) = b.water_dirty {
        water_revised = w != f.water_dirty;
        f.water_dirty = w;
    }
    if let Some(k) = b.conditions {
        f.conditions = k.unwrap_or_default().values()?;
    }
    if let Some(v) = b.visibility {
        f.visibility = v.as_str().to_owned();
    }

    f.save(&tx, sid, water_revised)?;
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

/// GET /users/:id/sessions?before=<id> (et /me/sessions)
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

/// GET /me/health-checks : sessions récentes sans réponse au suivi santé
/// (carte "Santocha, hier : tout va bien ?" du Profil). Vide sans consentement.
pub fn pending_health_checks(c: &Connection, uid: i64) -> Res {
    if !has_consent(c, uid)? {
        return ok(Value::Array(vec![]));
    }
    let (from, to) = HEALTH_CHECK_WINDOW;
    let ids: Vec<i64> = c
        .prepare_cached(
            "SELECT id FROM surf_sessions
             WHERE user_id = ?1 AND health_status IS NULL
               AND session_date BETWEEN date('now', ?2) AND date('now', ?3)
             ORDER BY session_date DESC, id DESC",
        )?
        .query_map(params![uid, from, to], |r| r.get(0))?
        .collect::<Result<_, _>>()?;
    sessions_json(c, ids, uid)
}

/// POST /sessions/:id/health-check {"status": "ok"} : "Tout va bien".
/// Enregistrer la réponse négative compte : sans elle, impossible de distinguer
/// "pas malade" de "pas répondu" dans les statistiques.
pub fn health_check(c: &mut Connection, uid: i64, sid: i64, req: &Req) -> Res {
    let _: HealthCheck = req.json()?;
    let tx = db::write_tx(c)?;
    ensure_owner(&tx, uid, sid)?;
    ensure_consent(&tx, uid)?;
    let status: Option<String> =
        tx.query_row("SELECT health_status FROM surf_sessions WHERE id = ?1", [sid], |r| r.get(0))?;
    if status.as_deref() == Some("issue") {
        return Err(ApiError::new(409, "symptoms already reported for this session"));
    }
    tx.execute(
        &format!("UPDATE surf_sessions SET health_status = 'ok', health_checked_at = {NOW} WHERE id = ?1"),
        [sid],
    )?;
    let v = views::session(&tx, sid, uid)?.ok_or_else(ApiError::internal)?;
    tx.commit()?;
    ok(v)
}

/// POST /sessions/:id/health-reports : "Signaler".
pub fn report_health(c: &mut Connection, uid: i64, sid: i64, req: &Req) -> Res {
    let b: NewHealthReport = req.json()?;
    let tx = db::write_tx(c)?;
    ensure_owner(&tx, uid, sid)?;
    ensure_consent(&tx, uid)?;

    let mut symptoms = b.symptoms;
    symptoms.sort();
    symptoms.dedup();
    validate::ensure(!symptoms.is_empty(), "symptoms must not be empty")?;
    let onset = validate::date(&tx, &b.onset_date, "onset_date")?;
    let session_date: String =
        tx.query_row("SELECT session_date FROM surf_sessions WHERE id = ?1", [sid], |r| r.get(0))?;
    validate::ensure(onset >= session_date, "onset_date must not be before the session date")?;
    let notes = validate::opt_text(b.notes, "notes", NOTES_MAX)?;

    tx.execute(
        "INSERT INTO health_reports (session_id, user_id, symptoms, onset_date, notes) VALUES (?1, ?2, ?3, ?4, ?5)",
        params![sid, uid, serde_json::to_string(&symptoms).map_err(|_| ApiError::internal())?, onset, notes],
    )?;
    tx.execute(
        &format!(
            "UPDATE surf_sessions SET health_status = 'issue', health_checked_at = {NOW} WHERE id = ?1"
        ),
        [sid],
    )?;
    let v = views::session(&tx, sid, uid)?.ok_or_else(ApiError::internal)?;
    tx.commit()?;
    created(v)
}

/// 404 si la session est invisible pour l'utilisateur.
pub fn ensure_visible(c: &Connection, uid: i64, sid: i64) -> Result<(), ApiError> {
    if views::can_see(c, uid, sid)? { Ok(()) } else { Err(ApiError::not_found("session")) }
}

/// 404 si la session est invisible pour l'utilisateur, 403 s'il la voit sans en être propriétaire.
pub fn ensure_owner(c: &Connection, uid: i64, sid: i64) -> Result<(), ApiError> {
    let owner: Option<i64> = c
        .query_row("SELECT user_id FROM surf_sessions WHERE id = ?1", [sid], |r| r.get(0))
        .optional()?;
    match owner {
        Some(o) if o == uid => Ok(()),
        Some(_) if views::can_see(c, uid, sid)? => Err(ApiError::new(403, "not your session")),
        _ => Err(ApiError::not_found("session")),
    }
}

fn has_consent(c: &Connection, uid: i64) -> Result<bool, ApiError> {
    Ok(c.query_row("SELECT health_consent_at IS NOT NULL FROM users WHERE id = ?1", [uid], |r| r.get(0))?)
}

fn ensure_consent(c: &Connection, uid: i64) -> Result<(), ApiError> {
    if has_consent(c, uid)? {
        Ok(())
    } else {
        Err(ApiError::new(403, "health data consent required (PATCH /me {\"health_consent\": true})"))
    }
}

/// Remplace les tags d'une session. On ne peut taguer que ses amis (suivi mutuel).
fn set_tags(c: &Connection, uid: i64, sid: i64, ids: &[i64]) -> Result<(), ApiError> {
    validate::ensure(ids.len() <= MAX_TAGS, format!("at most {MAX_TAGS} tagged users"))?;
    // Garder les tags inchangés pour préserver leur notification et son statut lu.
    let existing: Vec<i64> = c.prepare("SELECT user_id FROM session_tags WHERE session_id = ?1")?
        .query_map([sid], |r| r.get(0))?.collect::<Result<_, _>>()?;
    for id in existing {
        if !ids.contains(&id) {
            c.execute("DELETE FROM session_tags WHERE session_id = ?1 AND user_id = ?2", [sid, id])?;
        }
    }
    for &id in ids {
        validate::ensure(views::are_friends(c, uid, id)?, format!("user {id} is not your friend"))?;
        c.execute("INSERT OR IGNORE INTO session_tags (session_id, user_id) VALUES (?1, ?2)", [sid, id])?;
    }
    Ok(())
}

fn list<P: Params>(c: &Connection, sql: &str, p: P, viewer: i64) -> Res {
    let ids: Vec<i64> = c.prepare_cached(sql)?.query_map(p, |r| r.get(0))?.collect::<Result<_, _>>()?;
    sessions_json(c, ids, viewer)
}

fn sessions_json(c: &Connection, ids: Vec<i64>, viewer: i64) -> Res {
    let mut out = Vec::with_capacity(ids.len());
    for id in ids {
        if let Some(v) = views::session(c, id, viewer)? {
            out.push(v);
        }
    }
    ok(Value::Array(out))
}
