//! Spots de surf : recherche (nom, proximité), fiche, création.

use rusqlite::{params, Connection};
use serde::Deserialize;
use serde_json::{json, Value};

use super::{validate, views};
use crate::http::{created, ok, ApiError, Req, Res};

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct NewSpot {
    name: String,
    /// Ex. "Hossegor, Landes"
    region: Option<String>,
    country: String,
    lat: f64,
    lon: f64,
}

pub fn ensure_exists(c: &Connection, id: i64) -> Result<(), ApiError> {
    let exists: bool = c
        .prepare_cached("SELECT EXISTS (SELECT 1 FROM spots WHERE id = ?1)")?
        .query_row([id], |r| r.get(0))?;
    validate::ensure(exists, format!("unknown spot_id {id}"))
}

/// GET /spots?q=&lat=&lon=&limit=
/// Filtre par nom ou région (insensible à la casse et aux accents), trie par distance si lat/lon fournis.
/// Le filtrage se fait en mémoire : suffisant tant que la base compte quelques milliers de spots.
pub fn list(c: &Connection, req: &Req) -> Res {
    let needle = req.query.get("q").map(|q| fold(q.trim())).filter(|q| !q.is_empty());
    let lat: Option<f64> = req.q("lat")?;
    let lon: Option<f64> = req.q("lon")?;
    validate::ensure(lat.is_some() == lon.is_some(), "lat and lon must be given together")?;
    let origin = lat.zip(lon);
    let limit = req.q::<usize>("limit")?.unwrap_or(50).clamp(1, 100);

    let mut stmt = c.prepare_cached("SELECT id, name, region, country, lat, lon, osm_ref FROM spots")?;
    let rows = stmt.query_map([], |r| {
        Ok(Spot {
            id: r.get(0)?,
            name: r.get(1)?,
            region: r.get(2)?,
            country: r.get(3)?,
            lat: r.get(4)?,
            lon: r.get(5)?,
            osm_ref: r.get(6)?,
        })
    })?;

    let mut hits = Vec::new();
    for row in rows {
        let s = row?;
        if let Some(n) = &needle {
            let haystack = fold(&format!("{} {}", s.name, s.region.as_deref().unwrap_or("")));
            if !haystack.contains(n.as_str()) {
                continue;
            }
        }
        let dist = origin.map(|(la, lo)| haversine_km(la, lo, s.lat, s.lon));
        hits.push((dist, s));
    }
    hits.sort_by(|a, b| match (a.0, b.0) {
        (Some(x), Some(y)) => x.total_cmp(&y),
        _ => a.1.name.cmp(&b.1.name),
    });

    let out: Vec<Value> = hits
        .into_iter()
        .take(limit)
        .map(|(dist, s)| {
            let mut v = json!({
                "id": s.id, "name": s.name, "region": s.region, "country": s.country, "lat": s.lat, "lon": s.lon,
                "osm_ref": s.osm_ref,
            });
            if let Some(d) = dist {
                v["distance_km"] = json!((d * 10.0).round() / 10.0);
            }
            v
        })
        .collect();
    ok(Value::Array(out))
}

/// Fiche spot + avis des surfeurs sur les 7 derniers jours.
/// La qualité de l'eau n'y figure pas : elle n'est publiée qu'agrégée, pour l'association.
pub fn get(c: &Connection, id: i64) -> Res {
    let mut v = views::spot(c, id)?.ok_or_else(|| ApiError::not_found("spot"))?;
    v["last_7_days"] = c.query_row(
        "SELECT count(*), round(avg(wave_quality), 1),
                count(*) FILTER (WHERE crowd = 'calm'),
                count(*) FILTER (WHERE crowd = 'ok'),
                count(*) FILTER (WHERE crowd = 'crowded')
         FROM surf_sessions
         WHERE spot_id = ?1 AND session_date >= date('now', '-7 days')",
        [id],
        |r| {
            Ok(json!({
                "sessions": r.get::<_, i64>(0)?,
                "avg_wave_quality": r.get::<_, Option<f64>>(1)?,
                "crowd": {
                    "calm": r.get::<_, i64>(2)?,
                    "ok": r.get::<_, i64>(3)?,
                    "crowded": r.get::<_, i64>(4)?,
                },
            }))
        },
    )?;
    ok(v)
}

pub fn create(c: &mut Connection, uid: i64, req: &Req) -> Res {
    let b: NewSpot = req.json()?;
    let name = validate::text(&b.name, "name", 1, 100)?;
    let region = validate::opt_text(b.region, "region", 100)?;
    let country = b.country.trim().to_ascii_uppercase();
    validate::ensure(
        country.len() == 2 && country.bytes().all(|b| b.is_ascii_uppercase()),
        "country must be an ISO 3166-1 alpha-2 code",
    )?;
    validate::ensure((-90.0..=90.0).contains(&b.lat), "lat must be between -90 and 90")?;
    validate::ensure((-180.0..=180.0).contains(&b.lon), "lon must be between -180 and 180")?;

    c.execute(
        "INSERT INTO spots (name, region, country, lat, lon, created_by) VALUES (?1, ?2, ?3, ?4, ?5, ?6)",
        params![name, region, country, b.lat, b.lon, uid],
    )?;
    created(views::spot(c, c.last_insert_rowid())?.ok_or_else(ApiError::internal)?)
}

struct Spot {
    id: i64,
    name: String,
    region: Option<String>,
    country: String,
    lat: f64,
    lon: f64,
    osm_ref: Option<String>,
}

fn haversine_km(lat1: f64, lon1: f64, lat2: f64, lon2: f64) -> f64 {
    let (dlat, dlon) = ((lat2 - lat1).to_radians(), (lon2 - lon1).to_radians());
    let a = (dlat / 2.0).sin().powi(2)
        + lat1.to_radians().cos() * lat2.to_radians().cos() * (dlon / 2.0).sin().powi(2);
    6371.0 * 2.0 * a.sqrt().min(1.0).asin()
}

/// Minuscules sans accents : "Côte" et "cote" se retrouvent.
pub(super) fn fold(s: &str) -> String {
    s.chars()
        .flat_map(char::to_lowercase)
        .map(|c| match c {
            'à' | 'á' | 'â' | 'ã' | 'ä' | 'å' => 'a',
            'ç' => 'c',
            'è' | 'é' | 'ê' | 'ë' => 'e',
            'ì' | 'í' | 'î' | 'ï' => 'i',
            'ñ' => 'n',
            'ò' | 'ó' | 'ô' | 'õ' | 'ö' => 'o',
            'ù' | 'ú' | 'û' | 'ü' => 'u',
            'ý' | 'ÿ' => 'y',
            c => c,
        })
        .collect()
}
