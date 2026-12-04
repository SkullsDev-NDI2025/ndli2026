//! Signalements privés, indépendants du feed et des accès MCP.
use rusqlite::{params, Connection, OptionalExtension};
use serde::Deserialize;
use serde_json::{json, Value};
use sha2::{Digest, Sha256};
use super::{sessions, validate, views};
use crate::{db::{self, NOW}, http::{created, ok, ApiError, Req, Res}};

const CATEGORIES: &[&str] = &["water","odor","waste","foam","discharge","algae"];
const SYMPTOMS: &[&str] = &["gastro","ear","eye","skin","respiratory","fever","other"];
#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct NewIncident {
    request_key: String,
    #[serde(default)] categories: Vec<String>,
    notes: Option<String>,
    contact_allowed: bool,
    share_identity: bool,
    #[serde(default)] symptoms: Vec<String>,
    onset_date: Option<String>,
    #[serde(default)] health_consent: bool,
}

pub fn create(c: &mut Connection, uid: i64, sid: i64, req: &Req) -> Res {
    let mut b: NewIncident = req.json()?;
    let key = validate::text(&b.request_key,"request_key",1,80)?;
    b.categories.sort(); b.categories.dedup(); b.symptoms.sort(); b.symptoms.dedup();
    validate::ensure(b.share_identity,"incident sharing agreement required")?;
    validate::ensure(b.categories.iter().all(|s|CATEGORIES.contains(&s.as_str())),"invalid incident category")?;
    validate::ensure(b.symptoms.iter().all(|s|SYMPTOMS.contains(&s.as_str())),"invalid symptom")?;
    validate::ensure(!b.categories.is_empty() || !b.symptoms.is_empty(),"choose an incident category or symptom")?;
    validate::ensure(b.symptoms.is_empty() || b.health_consent,"health consent required for symptoms")?;
    validate::ensure(!b.symptoms.is_empty() || b.onset_date.is_none(),"onset_date requires symptoms")?;
    let notes = validate::opt_text(b.notes,"notes",1000)?;
    let tx = db::write_tx(c)?;
    sessions::ensure_owner(&tx,uid,sid)?;
    let session_date: String = tx.query_row("SELECT session_date FROM surf_sessions WHERE id=?1",[sid],|r|r.get(0))?;
    let onset = if b.symptoms.is_empty() {None} else {
        let value = validate::date(&tx,b.onset_date.as_deref().unwrap_or(&session_date),"onset_date")?;
        validate::ensure(value>=session_date,"onset_date must not be before the session")?; Some(value)
    };
    let fingerprint = Sha256::digest(json!({"session_id":sid,"categories":b.categories,"notes":notes,"contact":b.contact_allowed,"symptoms":b.symptoms,"onset":onset}).to_string().as_bytes()).to_vec();
    if let Some((id,hash)) = tx.query_row("SELECT id,payload_hash FROM incident_reports WHERE user_id=?1 AND request_key=?2",params![uid,key],|r|Ok((r.get::<_,i64>(0)?,r.get::<_,Vec<u8>>(1)?))).optional()? {
        if hash != fingerprint { return Err(ApiError::new(409,"incident request key already used")); }
        return get(&tx,uid,id);
    }
    // Conserver le contexte partagé, même si le carnet ou le profil sont modifiés ensuite.
    let session = views::session(&tx,sid,uid)?.ok_or_else(ApiError::internal)?;
    let email: Option<String> = if b.contact_allowed { Some(tx.query_row("SELECT email FROM users WHERE id=?1",[uid],|r|r.get(0))?) } else {None};
    let context = json!({"spot":session["spot"],"session_date":session["session_date"],"start_time":session["start_time"],"reporter_name":session["user"]["display_name"],"contact_email":email});
    let health_id = if !b.symptoms.is_empty() {
        tx.execute("INSERT INTO health_reports(session_id,user_id,symptoms,onset_date) VALUES(?1,?2,?3,?4)",params![sid,uid,json!(b.symptoms).to_string(),onset])?;
        let id = tx.last_insert_rowid();
        tx.execute(&format!("UPDATE surf_sessions SET health_status='issue',health_checked_at={NOW} WHERE id=?1"),[sid])?;
        Some(id)
    } else {None};
    // Un signalement de santé seul n'indique pas implicitement que l'eau était sale.
    if !b.categories.is_empty() {
        tx.execute(&format!("UPDATE surf_sessions SET water_dirty=1,water_dirty_revised_at={NOW},updated_at={NOW} WHERE id=?1"),[sid])?;
    }
    tx.execute(&format!("INSERT INTO incident_reports(user_id,session_id,request_key,payload_hash,categories,notes,contact_allowed,health_consent_at,health_report_id,context)
        VALUES(?1,?2,?3,?4,?5,?6,?7,CASE WHEN ?8 THEN {NOW} END,?9,?10)"),params![uid,sid,key,fingerprint,json!(b.categories).to_string(),notes,b.contact_allowed,!b.symptoms.is_empty(),health_id,context.to_string()])?;
    let id = tx.last_insert_rowid(); tx.commit()?;
    let reply = get(c,uid,id)?; created(reply.body.ok_or_else(ApiError::internal)?)
}

pub fn get(c: &Connection, uid: i64, id: i64) -> Res {
    let row: Option<(i64,String,Option<String>,bool,String,Option<i64>,String)> = c.query_row(
        "SELECT session_id,categories,notes,contact_allowed,created_at,health_report_id,context FROM incident_reports WHERE id=?1 AND user_id=?2",params![id,uid],
        |r| Ok((r.get(0)?,r.get(1)?,r.get(2)?,r.get(3)?,r.get(4)?,r.get(5)?,r.get(6)?))).optional()?;
    let (sid,categories,notes,contact,at,health_id,context) = row.ok_or_else(||ApiError::not_found("incident"))?;
    ok(json!({"id":id,"session_id":sid,"categories":serde_json::from_str::<Value>(&categories).map_err(|_|ApiError::internal())?,
        "context":serde_json::from_str::<Value>(&context).map_err(|_|ApiError::internal())?,"notes":notes,"contact_allowed":contact,"created_at":at,"has_health_report":health_id.is_some()}))
}

/// Accès opérateur distinct : jamais une route ouverte aux comptes ou aux jetons MCP.
/// Aucun e-mail automatique : l'association consulte les signalements via cet accès.
pub fn association(c: &Connection, req: &Req) -> Res {
    let expected = std::env::var("LAUT_ASSOCIATION_TOKEN").unwrap_or_default();
    if expected.len()<32 { return Err(ApiError::new(503,"association access is not configured")); }
    if req.token_from_cookie || req.token.as_deref().is_none_or(|t| Sha256::digest(t.as_bytes()) != Sha256::digest(expected.as_bytes())) {
        return Err(ApiError::unauthorized());
    }
    let after: i64 = req.q("after")?.unwrap_or(0);
    let ids = c.prepare("SELECT id,user_id FROM incident_reports WHERE id>?1 ORDER BY id LIMIT 10")?
        .query_map([after],|r|Ok((r.get::<_,i64>(0)?,r.get::<_,i64>(1)?)))?.collect::<Result<Vec<_>,_>>()?;
    let mut out = Vec::new();
    for (id,uid) in ids {
        let mut v = get(c,uid,id)?.body.ok_or_else(ApiError::internal)?;
        let context = v["context"].clone();
        for field in ["spot","session_date","start_time","reporter_name"] { v[field] = context[field].clone(); }
        // Exposer uniquement le rapport consenti dans CET incident, pas le dossier santé.
        let symptoms: Option<String> = c.query_row("SELECT h.symptoms FROM incident_reports i JOIN health_reports h ON h.id=i.health_report_id WHERE i.id=?1 AND i.health_consent_at IS NOT NULL",[id],|r|r.get(0)).optional()?;
        v["symptoms"] = symptoms.map(|s|serde_json::from_str::<Value>(&s).unwrap_or(Value::Null)).unwrap_or(json!([]));
        if v["contact_allowed"] == true {
            v["contact_email"] = context["contact_email"].clone();
        }
        v.as_object_mut().ok_or_else(ApiError::internal)?.remove("context");
        out.push(v);
    }
    ok(json!({"next_after":out.last().and_then(|v|v["id"].as_i64()),"items":out}))
}
