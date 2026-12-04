//! Connexion SQLite et migrations (versionnées via PRAGMA user_version).

use std::error::Error;

use rusqlite::{Connection, Result, Transaction, TransactionBehavior};

/// Ajouter une migration = ajouter un fichier à la FIN de cette liste.
/// Ne jamais modifier une migration déjà déployée.
const MIGRATIONS: &[&str] = &[
    include_str!("../migrations/001_init.sql"),
    include_str!("../migrations/002_maquettes.sql"),
    include_str!("../migrations/003_spots_osm.sql"),
    include_str!("../migrations/004_onboarding.sql"),
    include_str!("../migrations/005_terminal.sql"),
    include_str!("../migrations/005_notifications.sql"),
    include_str!("../migrations/006_follow_notifications.sql"),
    include_str!("../migrations/008_mcp.sql"),
<<<<<<< HEAD
    include_str!("../migrations/006_public_profile.sql"),
    include_str!("../migrations/009_incidents.sql"),
=======
    include_str!("../migrations/009_public_profile.sql"),
>>>>>>> main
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
    let version: i64 = c.query_row("PRAGMA user_version", [], |r| r.get(0))?;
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
