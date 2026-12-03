//! Couche HTTP : lecture de la requête, réponses JSON, erreurs.

use std::{collections::HashMap, io::Read, str::FromStr};

use rusqlite::{ffi, Connection};
use serde::de::DeserializeOwned;
use serde_json::{json, Value};
use tiny_http::{Header, Method, Request, Response};

const MAX_BODY: usize = 64 * 1024;

pub struct Req {
    pub method: String,
    pub path: Vec<String>,
    pub query: HashMap<String, String>,
    pub token: Option<String>,
    pub body: Vec<u8>,
}

impl Req {
    /// Corps JSON désérialisé ; un corps vide vaut `{}`.
    pub fn json<T: DeserializeOwned>(&self) -> Result<T, ApiError> {
        let body: &[u8] = if self.body.iter().all(u8::is_ascii_whitespace) { b"{}" } else { &self.body };
        serde_json::from_slice(body).map_err(|e| ApiError::bad(format!("invalid body: {e}")))
    }

    /// Paramètre de query string typé (absent ou vide = None).
    pub fn q<T: FromStr>(&self, key: &str) -> Result<Option<T>, ApiError> {
        match self.query.get(key).map(|v| v.trim()) {
            None | Some("") => Ok(None),
            Some(v) => v
                .parse()
                .map(Some)
                .map_err(|_| ApiError::bad(format!("invalid query parameter `{key}`"))),
        }
    }
}

#[derive(Debug)]
pub struct ApiError {
    pub status: u16,
    pub msg: String,
}

impl ApiError {
    pub fn new(status: u16, msg: impl Into<String>) -> Self {
        Self { status, msg: msg.into() }
    }
    pub fn bad(msg: impl Into<String>) -> Self {
        Self::new(400, msg)
    }
    pub fn unauthorized() -> Self {
        Self::new(401, "authentication required")
    }
    pub fn not_found(what: &str) -> Self {
        Self::new(404, format!("{what} not found"))
    }
    pub fn internal() -> Self {
        Self::new(500, "internal error")
    }
}

impl From<rusqlite::Error> for ApiError {
    fn from(e: rusqlite::Error) -> Self {
        if let rusqlite::Error::SqliteFailure(f, _) = &e {
            match f.extended_code {
                ffi::SQLITE_CONSTRAINT_UNIQUE | ffi::SQLITE_CONSTRAINT_PRIMARYKEY => {
                    return Self::new(409, "already exists")
                }
                ffi::SQLITE_CONSTRAINT_CHECK
                | ffi::SQLITE_CONSTRAINT_FOREIGNKEY
                | ffi::SQLITE_CONSTRAINT_NOTNULL => return Self::bad("constraint violation"),
                _ if f.code == rusqlite::ErrorCode::DatabaseBusy => {
                    return Self::new(503, "database busy, retry")
                }
                _ => {}
            }
        }
        eprintln!("db error: {e}");
        Self::internal()
    }
}

pub struct Reply {
    pub status: u16,
    pub body: Option<Value>,
}

pub type Res = Result<Reply, ApiError>;

pub fn ok(v: Value) -> Res {
    Ok(Reply { status: 200, body: Some(v) })
}
pub fn created(v: Value) -> Res {
    Ok(Reply { status: 201, body: Some(v) })
}
pub fn no_content() -> Res {
    Ok(Reply { status: 204, body: None })
}

fn read(rq: &mut Request) -> Result<Req, ApiError> {
    let url = rq.url().to_owned();
    let (path, query) = url.split_once('?').unwrap_or((&url, ""));
    let token = rq
        .headers()
        .iter()
        .find(|h| h.field.equiv("Authorization"))
        .and_then(|h| h.value.as_str().strip_prefix("Bearer "))
        .map(|t| t.trim().to_owned());
    let method = rq.method().as_str().to_owned();

    let mut body = Vec::new();
    rq.as_reader()
        .take(MAX_BODY as u64 + 1)
        .read_to_end(&mut body)
        .map_err(|_| ApiError::bad("unreadable body"))?;
    if body.len() > MAX_BODY {
        return Err(ApiError::new(413, "body too large"));
    }

    Ok(Req {
        method,
        path: path.split('/').filter(|s| !s.is_empty()).map(str::to_owned).collect(),
        query: parse_query(query),
        token,
        body,
    })
}

pub fn serve(conn: &mut Connection, mut rq: Request) {
    let (status, body) = if *rq.method() == Method::Options {
        (204, None)
    } else {
        match read(&mut rq).and_then(|req| crate::api::dispatch(conn, &req)) {
            Ok(r) => (r.status, r.body.map(|v| v.to_string())),
            Err(e) => (e.status, Some(json!({ "error": e.msg }).to_string())),
        }
    };

    let has_body = body.is_some();
    let mut resp = Response::from_data(body.unwrap_or_default().into_bytes()).with_status_code(status);
    resp.add_header(header("Access-Control-Allow-Origin", "*"));
    resp.add_header(header("Access-Control-Allow-Headers", "authorization, content-type"));
    resp.add_header(header("Access-Control-Allow-Methods", "GET, POST, PATCH, DELETE, OPTIONS"));
    if has_body {
        resp.add_header(header("Content-Type", "application/json"));
    }
    let _ = rq.respond(resp);
}

fn header(k: &str, v: &str) -> Header {
    Header::from_bytes(k.as_bytes(), v.as_bytes()).expect("static header")
}

fn parse_query(q: &str) -> HashMap<String, String> {
    q.split('&')
        .filter(|kv| !kv.is_empty())
        .map(|kv| {
            let (k, v) = kv.split_once('=').unwrap_or((kv, ""));
            (url_decode(k), url_decode(v))
        })
        .collect()
}

fn url_decode(s: &str) -> String {
    fn hex(c: u8) -> Option<u8> {
        (c as char).to_digit(16).map(|d| d as u8)
    }
    let b = s.as_bytes();
    let mut out = Vec::with_capacity(b.len());
    let mut i = 0;
    while i < b.len() {
        match b[i] {
            b'+' => out.push(b' '),
            b'%' if i + 2 < b.len() => match (hex(b[i + 1]), hex(b[i + 2])) {
                (Some(h), Some(l)) => {
                    out.push(h << 4 | l);
                    i += 2;
                }
                _ => out.push(b'%'),
            },
            c => out.push(c),
        }
        i += 1;
    }
    String::from_utf8_lossy(&out).into_owned()
}
