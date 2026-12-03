//! Profil de l'utilisateur connecté.

use rusqlite::{params, Connection};
use serde::Deserialize;

use super::{spots, validate, views};
use crate::{
    db::{self, NOW},
    http::{no_content, ok, Req, Res},
};

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct UpdateMe {
    display_name: Option<String>,
    /// `null` retire le spot favori.
    #[serde(default, deserialize_with = "validate::patch")]
    favorite_spot_id: Option<Option<i64>>,
    health_consent: Option<bool>,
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

    let me = views::me(&tx, uid)?;
    tx.commit()?;
    ok(me)
}

/// Droit à l'effacement (RGPD) : supprime le compte et, en cascade, sessions et données de santé.
pub fn delete(c: &mut Connection, uid: i64) -> Res {
    c.execute("DELETE FROM users WHERE id = ?1", [uid])?;
    no_content()
}
