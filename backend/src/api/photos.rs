//! Photos de sessions : validation, réencodage sans EXIF et stockage privé.
use super::sessions;
use crate::{
    db,
    http::{created, no_content, ok, ApiError, Req, Res},
    storage::Storage,
};
use base64::{engine::general_purpose::STANDARD, Engine};
use image::{
    codecs::jpeg::{JpegDecoder, JpegEncoder},
    DynamicImage, ImageDecoder, Limits,
};
use rusqlite::{params, Connection, OptionalExtension};
use serde::Deserialize;
use serde_json::{json, Value};
use sha2::{Digest, Sha256};
use std::io::Cursor;

const MAX_BYTES: usize = 1024 * 1024;
#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct Upload {
    request_key: String,
    data: String,
}
fn invalid() -> ApiError {
    ApiError::bad("invalid photo")
}

pub fn process(bytes: &[u8]) -> Result<(Vec<u8>, u32, u32), ApiError> {
    if bytes.len() > 2 * MAX_BYTES {
        return Err(ApiError::new(413, "photo too large"));
    }
    let mut decoder = JpegDecoder::new(Cursor::new(bytes)).map_err(|_| invalid())?;
    let (w, h) = decoder.dimensions();
    if w == 0 || h == 0 || u64::from(w) * u64::from(h) > 24_000_000 {
        return Err(invalid());
    }
    let mut limits = Limits::default();
    limits.max_alloc = Some(128 * 1024 * 1024);
    decoder.set_limits(limits).map_err(|_| invalid())?;
    let orientation = decoder.orientation().map_err(|_| invalid())?;
    let mut img = DynamicImage::from_decoder(decoder).map_err(|_| invalid())?;
    img.apply_orientation(orientation);
    if img.width() > 1600 || img.height() > 1600 {
        img = img.resize(1600, 1600, image::imageops::FilterType::Triangle);
    }
    let rgb = img.to_rgb8();
    for quality in [82, 70, 58] {
        let mut out = Vec::new();
        JpegEncoder::new_with_quality(&mut out, quality)
            .encode(
                rgb.as_raw(),
                rgb.width(),
                rgb.height(),
                image::ExtendedColorType::Rgb8,
            )
            .map_err(|_| invalid())?;
        if out.len() <= MAX_BYTES {
            return Ok((out, rgb.width(), rgb.height()));
        }
    }
    Err(ApiError::new(413, "photo too large"))
}
fn photo(c: &Connection, id: i64, storage: &Storage) -> Result<Value, ApiError> {
    let (key, w, h, bytes): (String, i64, i64, i64) = c.query_row(
        "SELECT object_key,width,height,byte_size FROM session_photos WHERE id=?1",
        [id],
        |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?, r.get(3)?)),
    )?;
    Ok(json!({"id":id,"url":storage.read_url(&key)?,"width":w,"height":h,"byte_size":bytes}))
}
pub fn list(c: &Connection, uid: i64, sid: i64) -> Res {
    sessions::ensure_visible(c, uid, sid)?;
    let ids = c
        .prepare("SELECT id FROM session_photos WHERE session_id=?1 ORDER BY id")?
        .query_map([sid], |r| r.get::<_, i64>(0))?
        .collect::<Result<Vec<_>, _>>()?;
    if ids.is_empty() {
        return ok(json!([]));
    }
    let storage = Storage::from_env()?;
    ok(Value::Array(
        ids.into_iter()
            .map(|id| photo(c, id, &storage))
            .collect::<Result<_, _>>()?,
    ))
}
pub fn upload(c: &mut Connection, uid: i64, sid: i64, req: &Req) -> Res {
    sessions::ensure_owner(c, uid, sid)?;
    let input: Upload = req.json()?;
    if !(8..=80).contains(&input.request_key.len())
        || !input
            .request_key
            .bytes()
            .all(|b| b.is_ascii_alphanumeric() || b"-_.".contains(&b))
    {
        return Err(invalid());
    }
    if input.data.len() > 2 * MAX_BYTES * 4 / 3 + 4 {
        return Err(ApiError::new(413, "photo too large"));
    }
    let source = STANDARD.decode(&input.data).map_err(|_| invalid())?;
    let hash: String = Sha256::digest(&source)
        .iter()
        .map(|b| format!("{b:02x}"))
        .collect();
    let existing: Option<(i64, String)> = c
        .query_row(
            "SELECT id,content_hash FROM session_photos WHERE session_id=?1 AND request_key=?2",
            params![sid, input.request_key],
            |r| Ok((r.get(0)?, r.get(1)?)),
        )
        .optional()?;
    let storage = Storage::from_env()?;
    if let Some((id, old_hash)) = existing {
        if hash != old_hash {
            return Err(ApiError::new(409, "photo request key already used"));
        }
        return ok(photo(c, id, &storage)?);
    }
    let count: i64 = c.query_row(
        "SELECT count(*) FROM session_photos WHERE session_id=?1",
        [sid],
        |r| r.get(0),
    )?;
    if count >= 4 {
        return Err(ApiError::bad("too many photos"));
    }
    let (bytes, w, h) = process(&source)?;
    let mut random = [0u8; 16];
    getrandom::fill(&mut random).map_err(|_| ApiError::internal())?;
    let random: String = random.iter().map(|b| format!("{b:02x}")).collect();
    let key = format!("sessions/{sid}/{random}.jpg");
    // Enregistrer l’intention de nettoyage AVANT l’appel réseau : un crash ne laisse pas d’orphelin.
    c.execute(
        "INSERT INTO media_delete_queue(object_key,not_before) VALUES(?1,unixepoch()+300)",
        [&key],
    )?;
    storage.put(&key, &bytes)?;
    let tx = db::write_tx(c)?;
    sessions::ensure_owner(&tx, uid, sid)?;
    let count: i64 = tx.query_row(
        "SELECT count(*) FROM session_photos WHERE session_id=?1",
        [sid],
        |r| r.get(0),
    )?;
    if count >= 4 {
        return Err(ApiError::bad("too many photos"));
    }
    tx.execute("INSERT INTO session_photos(session_id,request_key,content_hash,object_key,width,height,byte_size) VALUES(?1,?2,?3,?4,?5,?6,?7)",params![sid,input.request_key,hash,key,w,h,bytes.len()])?;
    let id = tx.last_insert_rowid();
    tx.execute("DELETE FROM media_delete_queue WHERE object_key=?1", [&key])?;
    tx.commit()?;
    created(photo(c, id, &storage)?)
}
pub fn delete(c: &mut Connection, uid: i64, sid: i64, id: i64) -> Res {
    let tx = db::write_tx(c)?;
    sessions::ensure_owner(&tx, uid, sid)?;
    if tx.execute(
        "DELETE FROM session_photos WHERE id=?1 AND session_id=?2",
        params![id, sid],
    )? == 0
    {
        return Err(ApiError::not_found("photo"));
    }
    tx.commit()?;
    // L’effacement S3 est traité par le worker : la suppression dans l’app
    // reste immédiate même si le stockage est lent ou indisponible.
    no_content()
}
pub fn cleanup(c: &Connection) {
    let run = || -> Result<(), ApiError> {
        let storage = Storage::from_env()?;
        let keys = c.prepare("SELECT object_key FROM media_delete_queue WHERE not_before <= unixepoch() LIMIT 20")?.query_map([],|r|r.get::<_,String>(0))?.collect::<Result<Vec<_>,_>>()?;
        for key in keys {
            // Les intentions récentes peuvent correspondre à un upload en cours.
            if key.starts_with("sessions/") && storage.delete(&key).is_ok() {
                c.execute("DELETE FROM media_delete_queue WHERE object_key=?1", [key])?;
            }
        }
        Ok(())
    };
    let _ = run();
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::collections::HashMap;
    fn jpeg(w: u32, h: u32) -> Vec<u8> {
        let pixels = image::RgbImage::from_pixel(w, h, image::Rgb([30, 120, 160]));
        let mut bytes = Vec::new();
        JpegEncoder::new_with_quality(&mut bytes, 90)
            .encode(pixels.as_raw(), w, h, image::ExtendedColorType::Rgb8)
            .unwrap();
        bytes
    }
    fn fixture() -> (Connection, i64) {
        let mut c = db::open(":memory:").unwrap();
        db::migrate(&mut c).unwrap();
        c.execute_batch("INSERT INTO users(id,email,password_hash,display_name) VALUES(1,'photo-owner@example.test','test','Owner'),(2,'photo-viewer@example.test','test','Viewer'); INSERT INTO surf_sessions(id,user_id,spot_id,session_date,duration_min,visibility) VALUES(1,1,12,date('now'),90,'private');").unwrap();
        (c, 1)
    }
    fn insert(c: &Connection) {
        c.execute("INSERT INTO session_photos(session_id,request_key,content_hash,object_key,width,height,byte_size) VALUES(1,'request-one','hash','sessions/1/test.jpg',100,100,1000)",[]).unwrap();
    }
    #[test]
    fn jpeg_is_oriented_resized_and_metadata_removed() {
        let original = jpeg(2100, 700);
        let exif=b"Exif\0\0II\x2a\0\x08\0\0\0\x01\0\x12\x01\x03\0\x01\0\0\0\x06\0\0\0\0\0\0\0GPS-private-secret";
        let mut input = original[..2].to_vec();
        input.extend_from_slice(&[0xff, 0xe1]);
        input.extend_from_slice(&((exif.len() + 2) as u16).to_be_bytes());
        input.extend_from_slice(exif);
        input.extend_from_slice(&original[2..]);
        let (bytes, w, h) = process(&input).unwrap();
        assert_eq!(h, 1600);
        assert!(w < h);
        assert!(bytes.len() <= MAX_BYTES);
        assert!(!bytes.windows(4).any(|s| s == b"Exif"));
        assert!(!bytes.windows(3).any(|s| s == b"GPS"));
        assert_eq!(
            JpegDecoder::new(Cursor::new(&bytes)).unwrap().dimensions(),
            (w, h)
        );
    }
    #[test]
    fn invalid_formats_and_oversized_input_are_rejected() {
        assert!(process(b"not an image").is_err());
        assert!(process(b"\x89PNG\r\n\x1a\n").is_err());
        assert_eq!(
            process(&vec![0; 2 * MAX_BYTES + 1]).unwrap_err().status,
            413
        );
        let mut bytes = jpeg(2, 2);
        let sof = bytes.windows(2).position(|w| w == [0xff, 0xc0]).unwrap();
        bytes[sof + 5..sof + 9].fill(0xff);
        assert!(process(&bytes).is_err());
    }
    #[test]
    fn photo_access_follows_session_visibility_and_ownership() {
        let (mut c, sid) = fixture();
        assert_eq!(list(&c, 2, sid).err().unwrap().status, 404);
        assert_eq!(list(&c, 1, sid).unwrap().body.unwrap(), json!([]));
        c.execute(
            "UPDATE surf_sessions SET visibility='public' WHERE id=?1",
            [sid],
        )
        .unwrap();
        let req = Req {
            method: "POST".into(),
            path: vec![],
            query: HashMap::new(),
            token: None,
            token_from_cookie: false,
            cookie_mode: false,
            csrf_header: false,
            body: b"{}".to_vec(),
        };
        assert_eq!(upload(&mut c, 2, sid, &req).err().unwrap().status, 403);
        insert(&c);
        assert_eq!(delete(&mut c, 2, sid, 1).err().unwrap().status, 403);
        delete(&mut c, 1, sid, 1).unwrap();
        assert_eq!(
            c.query_row("SELECT count(*) FROM media_delete_queue", [], |r| r
                .get::<_, i64>(0))
                .unwrap(),
            1
        );
    }
    #[test]
    fn deleting_sessions_and_accounts_queues_storage_cleanup() {
        for statement in [
            "DELETE FROM surf_sessions WHERE id=1",
            "DELETE FROM users WHERE id=1",
        ] {
            let (c, _) = fixture();
            insert(&c);
            c.execute(statement, []).unwrap();
            assert_eq!(
                c.query_row("SELECT count(*) FROM session_photos", [], |r| r
                    .get::<_, i64>(0))
                    .unwrap(),
                0
            );
            assert_eq!(
                c.query_row("SELECT object_key FROM media_delete_queue", [], |r| r
                    .get::<_, String>(0))
                    .unwrap(),
                "sessions/1/test.jpg"
            );
        }
    }
}
