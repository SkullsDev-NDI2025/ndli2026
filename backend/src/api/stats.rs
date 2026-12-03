//! Statistiques agrégées destinées à l'association.

use rusqlite::Connection;
use serde_json::{json, Value};

use crate::http::{ok, Res};

/// k-anonymat : un groupe (spot, mois) n'est publié qu'à partir de K surfeurs distincts.
const K_ANONYMITY: i64 = 5;

/// GET /stats/spots : par spot et par mois, sessions, eau sale signalée, sessions suivies de symptômes.
pub fn spots(c: &Connection) -> Res {
    let rows = c
        .prepare_cached(
            "SELECT s.spot_id, sp.name, strftime('%Y-%m', s.session_date) AS month,
                    count(*),
                    count(DISTINCT s.user_id),
                    count(*) FILTER (WHERE s.water_dirty = 1),
                    count(*) FILTER (WHERE EXISTS (SELECT 1 FROM health_reports h WHERE h.session_id = s.id))
             FROM surf_sessions s JOIN spots sp ON sp.id = s.spot_id
             GROUP BY s.spot_id, month
             HAVING count(DISTINCT s.user_id) >= ?1
             ORDER BY month DESC, s.spot_id",
        )?
        .query_map([K_ANONYMITY], |r| {
            Ok(json!({
                "spot_id": r.get::<_, i64>(0)?,
                "spot_name": r.get::<_, String>(1)?,
                "month": r.get::<_, String>(2)?,
                "sessions": r.get::<_, i64>(3)?,
                "surfers": r.get::<_, i64>(4)?,
                "dirty_water_reports": r.get::<_, i64>(5)?,
                "sessions_with_symptoms": r.get::<_, i64>(6)?,
            }))
        })?
        .collect::<Result<Vec<_>, _>>()?;
    ok(Value::Array(rows))
}
