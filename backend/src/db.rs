//! Connexion SQLite et migrations (versionnées via PRAGMA user_version).

use std::error::Error;

use rusqlite::{Connection, Result, Transaction, TransactionBehavior};

/// Ajouter une migration = ajouter un fichier à la FIN de cette liste.
/// Ne jamais modifier une migration déjà déployée.
/// La version SQLite suit l’ordre de cette liste, pas le préfixe du fichier.
/// Les deux préfixes historiques 005 restent inchangés pour conserver cet historique.
const MIGRATIONS: &[&str] = &[
    include_str!("../migrations/001_init.sql"),
    include_str!("../migrations/002_maquettes.sql"),
    include_str!("../migrations/003_spots_osm.sql"),
    include_str!("../migrations/004_onboarding.sql"),
    include_str!("../migrations/005_terminal.sql"),
    include_str!("../migrations/005_notifications.sql"),
    include_str!("../migrations/006_follow_notifications.sql"),
    include_str!("../migrations/008_mcp.sql"),
    // L'ordre de cette liste définit PRAGMA user_version : 010 passe avant 009_incidents
    // pour rester compatible avec les bases déjà migrées en version 9.
    include_str!("../migrations/010_public_profile.sql"),
    include_str!("../migrations/009_incidents.sql"),
    include_str!("../migrations/011_session_photos.sql"),
];

/// Horodatage ISO 8601 UTC, à interpoler dans les requêtes SQL.
pub const NOW: &str = "strftime('%Y-%m-%dT%H:%M:%fZ', 'now')";

pub fn open(path: &str) -> Result<Connection> {
    let c = Connection::open(path)?;
    c.execute_batch(
        "PRAGMA journal_mode = WAL;
         PRAGMA synchronous = NORMAL;
         PRAGMA foreign_keys = ON;
         PRAGMA busy_timeout = 5000;
         PRAGMA temp_store = MEMORY;",
    )?;
    Ok(c)
}

/// Procédure recommandée par SQLite pour les changements de schéma :
/// clés étrangères désactivées (sinon reconstruire une table supprime en cascade),
/// puis vérification d'intégrité avant chaque commit.
pub fn migrate(c: &mut Connection) -> std::result::Result<(), Box<dyn Error>> {
    c.execute_batch("PRAGMA foreign_keys = OFF")?;
    let result = apply(c);
    c.execute_batch("PRAGMA foreign_keys = ON")?;
    result
}

fn apply(c: &mut Connection) -> std::result::Result<(), Box<dyn Error>> {
    let mut version: i64 = c.query_row("PRAGMA user_version", [], |r| r.get(0))?;
    // Anciennes bases : la migration terminal a été insérée avant les notifications.
    // Reconnaître cet historique par son schéma, sans rejouer les tables déjà créées.
    if (5..=6).contains(&version) {
        let terminal: bool = c.query_row("SELECT EXISTS(SELECT 1 FROM sqlite_master WHERE type='table' AND name='terminal_shakas')", [], |r|r.get(0))?;
        let follow: bool = c.query_row("SELECT EXISTS(SELECT 1 FROM sqlite_master WHERE type='trigger' AND name='notify_follow')", [], |r|r.get(0))?;
        if !terminal && ((version == 5 && !follow) || (version == 6 && follow)) {
            let tx = c.transaction()?;
            tx.execute_batch(include_str!("../migrations/005_terminal.sql"))?;
            version += 1;
            tx.pragma_update(None, "user_version", version)?;
            tx.commit()?;
            eprintln!("aligned legacy notification migrations at version {version}");
        }
    }
    for (i, sql) in MIGRATIONS.iter().enumerate().skip(version as usize) {
        let tx = c.transaction()?;
        tx.execute_batch(sql)?;
        let broken: i64 = tx.query_row("SELECT count(*) FROM pragma_foreign_key_check", [], |r| r.get(0))?;
        if broken > 0 {
            return Err(format!("migration {} breaks {broken} foreign key(s)", i + 1).into());
        }
        tx.pragma_update(None, "user_version", i as i64 + 1)?;
        tx.commit()?;
        eprintln!("applied migration {}", i + 1);
    }
    Ok(())
}

/// Transaction d'écriture : IMMEDIATE évite les SQLITE_BUSY en cours de route.
pub fn write_tx(c: &mut Connection) -> Result<Transaction<'_>> {
    c.transaction_with_behavior(TransactionBehavior::Immediate)
}


#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn legacy_notification_versions_are_upgraded_without_replaying_existing_tables() {
        for follow in [false, true] {
            let mut c = open(":memory:").unwrap();
            for sql in &MIGRATIONS[..4] { c.execute_batch(sql).unwrap(); }
            c.execute_batch(include_str!("../migrations/005_notifications.sql")).unwrap();
            if follow { c.execute_batch(include_str!("../migrations/006_follow_notifications.sql")).unwrap(); }
            c.pragma_update(None, "user_version", if follow {6} else {5}).unwrap();
            c.execute_batch("INSERT INTO users(id,email,password_hash,display_name) VALUES(1,'legacy@example.test','test','Legacy'); INSERT INTO surf_sessions(id,user_id,spot_id,session_date,duration_min) VALUES(1,1,12,date('now'),90);").unwrap();
            migrate(&mut c).unwrap();
            migrate(&mut c).unwrap();
            assert_eq!(c.query_row("SELECT duration_min FROM surf_sessions WHERE id=1", [], |r|r.get::<_,i64>(0)).unwrap(),90);
            for table in ["terminal_shakas","notifications","mcp_tokens","incident_reports"] {
                assert!(c.query_row("SELECT EXISTS(SELECT 1 FROM sqlite_master WHERE name=?1)", [table], |r|r.get::<_,bool>(0)).unwrap());
            }
            assert_eq!(c.query_row("SELECT public_profile_at IS NULL FROM users WHERE id=1", [], |r|r.get::<_,bool>(0)).unwrap(),true);
        }
    }
}
