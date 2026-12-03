//! Connexion SQLite et migrations (versionnées via PRAGMA user_version).

use rusqlite::{Connection, Result, Transaction, TransactionBehavior};

/// Ajouter une migration = ajouter un fichier à la FIN de cette liste.
/// Ne jamais modifier une migration déjà déployée.
const MIGRATIONS: &[&str] = &[include_str!("../migrations/001_init.sql")];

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

pub fn migrate(c: &mut Connection) -> Result<()> {
    let version: i64 = c.query_row("PRAGMA user_version", [], |r| r.get(0))?;
    for (i, sql) in MIGRATIONS.iter().enumerate().skip(version as usize) {
        let tx = c.transaction()?;
        tx.execute_batch(sql)?;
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
