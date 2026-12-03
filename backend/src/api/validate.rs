//! Règles de validation des entrées.

use rusqlite::Connection;
use serde::{Deserialize, Deserializer};

use crate::http::ApiError;

pub fn ensure(cond: bool, msg: impl Into<String>) -> Result<(), ApiError> {
    if cond { Ok(()) } else { Err(ApiError::bad(msg)) }
}

/// Texte obligatoire, trimé, longueur en caractères dans [min, max].
pub fn text(s: &str, field: &str, min: usize, max: usize) -> Result<String, ApiError> {
    let t = s.trim();
    let n = t.chars().count();
    ensure((min..=max).contains(&n), format!("{field} must be {min} to {max} characters"))?;
    Ok(t.to_owned())
}

/// Texte facultatif : vide ou absent = None.
pub fn opt_text(s: Option<String>, field: &str, max: usize) -> Result<Option<String>, ApiError> {
    match s.as_deref().map(str::trim) {
        None | Some("") => Ok(None),
        Some(t) => text(t, field, 1, max).map(Some),
    }
}

pub fn email(s: &str) -> Result<String, ApiError> {
    let e = s.trim().to_lowercase();
    let valid = e.len() <= 254
        && !e.contains(char::is_whitespace)
        && match e.split_once('@') {
            Some((local, domain)) => {
                !local.is_empty()
                    && !domain.contains('@')
                    && domain.contains('.')
                    && !domain.starts_with('.')
                    && !domain.ends_with('.')
            }
            None => false,
        };
    ensure(valid, "invalid email")?;
    Ok(e)
}

pub fn password(p: &str) -> Result<(), ApiError> {
    ensure(p.chars().count() >= 8, "password must be at least 8 characters")?;
    // Limite de bcrypt.
    ensure(p.len() <= 72, "password must be at most 72 bytes")
}

pub fn int_range(v: i64, field: &str, min: i64, max: i64) -> Result<i64, ApiError> {
    ensure((min..=max).contains(&v), format!("{field} must be between {min} and {max}"))?;
    Ok(v)
}

/// Note facultative de 1 à 5.
pub fn rating(v: Option<i64>, field: &str) -> Result<Option<i64>, ApiError> {
    v.map(|x| int_range(x, field, 1, 5)).transpose()
}

/// Date YYYY-MM-DD réelle et pas dans le futur (+1 jour de tolérance pour les fuseaux).
pub fn date(c: &Connection, s: &str, field: &str) -> Result<String, ApiError> {
    let (valid, future): (bool, bool) = c.query_row(
        "SELECT date(?1) IS ?1, ?1 > date('now', '+1 day')",
        [s],
        |r| Ok((r.get(0)?, r.get(1)?)),
    )?;
    ensure(valid, format!("{field} must be a valid date (YYYY-MM-DD)"))?;
    ensure(!future, format!("{field} is in the future"))?;
    Ok(s.to_owned())
}

/// Heure "HH:MM" (00:00 à 23:59).
pub fn time(s: &str) -> Result<String, ApiError> {
    let b = s.as_bytes();
    // Chiffres vérifiés AVANT de découper la chaîne (un découpage hors frontière de caractère panique).
    let valid = b.len() == 5
        && b[2] == b':'
        && [b[0], b[1], b[3], b[4]].iter().all(u8::is_ascii_digit)
        && s[..2].parse::<u8>().is_ok_and(|h| h < 24)
        && s[3..].parse::<u8>().is_ok_and(|m| m < 60);
    ensure(valid, "start_time must be HH:MM")?;
    Ok(s.to_owned())
}

pub fn today(c: &Connection) -> Result<String, ApiError> {
    Ok(c.query_row("SELECT date('now')", [], |r| r.get(0))?)
}

/// Pour les PATCH : distingue champ absent (None) et `null` (Some(None)).
/// S'utilise avec `#[serde(default, deserialize_with = "patch")]`.
pub fn patch<'de, D: Deserializer<'de>, T: Deserialize<'de>>(d: D) -> Result<Option<Option<T>>, D::Error> {
    Option::<T>::deserialize(d).map(Some)
}
