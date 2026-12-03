//! Statistiques agrégées destinées à l'association.

use rusqlite::Connection;
use serde_json::{json, Value};

use crate::http::{ok, Res};

/// k-anonymat : un groupe (spot, mois) n'est publié qu'à partir de K surfeurs distincts.
const K_ANONYMITY: i64 = 5;

/// GET /stats/spots : par spot et par mois.
/// `health_answered` permet de calculer un taux de symptômes sur les seules sessions
/// où le surfeur a répondu au suivi santé ("tout va bien" ou "signaler").
pub fn spots(c: &Connection) -> Res {
    let rows = c
        .prepare_cached(
            "SELECT s.spot_id, sp.name, sp.region, substr(s.session_date, 1, 7) AS month,
                    count(*),
                    count(DISTINCT s.user_id),
                    count(*) FILTER (WHERE s.water_dirty = 1),
                    count(*) FILTER (WHERE s.health_status IS NOT NULL),
                    count(*) FILTER (WHERE s.health_status = 'issue')
             FROM surf_sessions s JOIN spots sp ON sp.id = s.spot_id
             JOIN users u ON u.id = s.user_id
             WHERE u.sessions_shared_at IS NOT NULL
             GROUP BY s.spot_id, month
             HAVING count(DISTINCT s.user_id) >= ?1
             ORDER BY month DESC, s.spot_id",
        )?
        .query_map([K_ANONYMITY], |r| {
            Ok(json!({
                "spot_id": r.get::<_, i64>(0)?,
                "spot_name": r.get::<_, String>(1)?,
                "spot_region": r.get::<_, Option<String>>(2)?,
                "month": r.get::<_, String>(3)?,
                "sessions": r.get::<_, i64>(4)?,
                "surfers": r.get::<_, i64>(5)?,
                "dirty_water_reports": r.get::<_, i64>(6)?,
                "health_answered": r.get::<_, i64>(7)?,
                "sessions_with_symptoms": r.get::<_, i64>(8)?,
            }))
        })?
        .collect::<Result<Vec<_>, _>>()?;
    ok(Value::Array(rows))
}
