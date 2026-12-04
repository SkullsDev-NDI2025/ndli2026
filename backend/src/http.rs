//! Couche HTTP : lecture de la requête, réponses JSON, erreurs.

use std::{collections::HashMap, env, io::Read, str::FromStr, sync::OnceLock};

use rusqlite::{ffi, Connection};
use serde::de::DeserializeOwned;
use serde_json::{json, Value};
use tiny_http::{Header, Method, Request, Response};

use crate::api::term;

const MAX_BODY: usize = 64 * 1024;

/// Nom du cookie de session (client web).
pub const SESSION_COOKIE: &str = "surf_session";

pub struct Config {
    /// Origines web autorisées à appeler l'API avec cookie (CORS_ORIGINS, séparées par des virgules).
    pub cors_origins: Vec<String>,
    /// Attribut `Secure` du cookie (COOKIE_SECURE=false seulement en dev, sur http://).
    pub cookie_secure: bool,
}

pub fn config() -> &'static Config {
    static CONFIG: OnceLock<Config> = OnceLock::new();
    CONFIG.get_or_init(|| Config {
        cors_origins: env::var("CORS_ORIGINS")
            .unwrap_or_else(|_| "http://localhost:8081".into())
            .split(',')
            .map(|o| o.trim().trim_end_matches('/').to_owned())
            .filter(|o| !o.is_empty())
            .collect(),
        cookie_secure: env::var("COOKIE_SECURE").map_or(true, |v| v != "false"),
    })
}

pub struct Req {
    pub method: String,
    pub path: Vec<String>,
    pub query: HashMap<String, String>,
    /// Jeton de session : header `Authorization: Bearer` (mobile) ou cookie (web).
    pub token: Option<String>,
    /// Le jeton vient du cookie (et non du header Authorization).
    pub token_from_cookie: bool,
    /// Le client web demande une session par cookie (`X-Auth-Mode: cookie`).
    pub cookie_mode: bool,
    /// Header anti-CSRF présent (`X-Requested-With`) : impossible à envoyer depuis
    /// un autre site sans passer le contrôle CORS.
    pub csrf_header: bool,
    pub body: Vec<u8>,
}

impl Req {
    /// Méthode qui modifie des données (protégée contre le CSRF en mode cookie).
    pub fn is_unsafe(&self) -> bool {
        !matches!(self.method.as_str(), "GET" | "HEAD" | "OPTIONS")
    }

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
    /// En-têtes supplémentaires (ex. Set-Cookie).
    pub headers: Vec<(&'static str, String)>,
}

impl Reply {
    pub fn with_header(mut self, k: &'static str, v: String) -> Self {
        self.headers.push((k, v));
        self
    }
}

pub type Res = Result<Reply, ApiError>;

pub fn reply(status: u16, body: Option<Value>) -> Reply {
    Reply { status, body, headers: Vec::new() }
}
pub fn ok(v: Value) -> Res {
    Ok(reply(200, Some(v)))
}
pub fn created(v: Value) -> Res {
    Ok(reply(201, Some(v)))
}
pub fn no_content() -> Res {
    Ok(reply(204, None))
}

pub fn header_value<'a>(rq: &'a Request, name: &'static str) -> Option<&'a str> {
    rq.headers().iter().find(|h| h.field.equiv(name)).map(|h| h.value.as_str())
}

fn cookie<'a>(rq: &'a Request, name: &str) -> Option<&'a str> {
    rq.headers()
        .iter()
        .filter(|h| h.field.equiv("Cookie"))
        .flat_map(|h| h.value.as_str().split(';'))
        .filter_map(|kv| kv.trim().split_once('='))
        .find(|(k, _)| *k == name)
        .map(|(_, v)| v)
}

pub fn read(rq: &mut Request) -> Result<Req, ApiError> {
    let url = rq.url().to_owned();
    let (path, query) = url.split_once('?').unwrap_or((&url, ""));
    let bearer = header_value(rq, "Authorization")
        .and_then(|v| v.strip_prefix("Bearer "))
        .map(|t| t.trim().to_owned());
    let from_cookie = cookie(rq, SESSION_COOKIE).filter(|v| !v.is_empty()).map(str::to_owned);
    let token_from_cookie = bearer.is_none() && from_cookie.is_some();
    let token = bearer.or(from_cookie);
    let cookie_mode = header_value(rq, "X-Auth-Mode").is_some_and(|v| v.eq_ignore_ascii_case("cookie"));
    let csrf_header = header_value(rq, "X-Requested-With").is_some_and(|v| !v.is_empty());
    let method = rq.method().as_str().to_owned();

    let mut body = Vec::new();
    // JPEG en base64, uniquement pour l’ajout de photos. Les autres routes gardent 64 Ko.
    let segments: Vec<_> = path.split('/').filter(|p| !p.is_empty()).collect();
    let is_photo = method == "POST" && matches!(segments.as_slice(), ["sessions", _, "photos"]);
    let max_body = if is_photo { 3 * 1024 * 1024 } else { MAX_BODY };
    rq.as_reader()
        .take(max_body as u64 + 1)
        .read_to_end(&mut body)
        .map_err(|_| ApiError::bad("unreadable body"))?;
    if body.len() > max_body {
        return Err(ApiError::new(413, "body too large"));
    }

    Ok(Req {
        method,
        path: path.split('/').filter(|s| !s.is_empty()).map(str::to_owned).collect(),
        query: parse_query(query),
        token,
        token_from_cookie,
        cookie_mode,
        csrf_header,
        body,
    })
}

pub fn serve(conn: &mut Connection, mut rq: Request) {
    let path = rq.url().split('?').next().unwrap_or_default();
    if path == term::PREFIX || path.starts_with(&format!("{}/", term::PREFIX)) {
        return term::serve(conn, rq);
    }

    // CORS avec cookies : l'origine doit être nommée explicitement (pas de `*`).
    // Les apps natives n'envoient pas d'Origin et ne sont pas concernées.
    let origin = header_value(&rq, "Origin")
        .map(|o| o.trim_end_matches('/'))
        .filter(|o| config().cors_origins.iter().any(|a| a == o))
        .map(str::to_owned);

    let mcp = path == "/mcp";
    let private_mcp = path.starts_with("/me/mcp-");
    let private_incident = path.starts_with("/incidents/") || path.starts_with("/association/") || path.contains("/photos");
    let r = if mcp {
        match crate::api::mcp::handle_http(conn, &mut rq) {
            Ok(r) => r,
            Err(e) => {
                let r = reply(e.status, Some(json!({ "error": e.msg })));
                if e.status == 401 { r.with_header("WWW-Authenticate", "Bearer realm=\"laut-mcp\"".into()) } else { r }
            }
        }
    } else if *rq.method() == Method::Options {
        reply(204, None)
    } else {
        match read(&mut rq).and_then(|req| crate::api::dispatch(conn, &req)) {
            Ok(r) => r,
            Err(e) => reply(e.status, Some(json!({ "error": e.msg }))),
        }
    };

    let body = r.body.map(|v| v.to_string());
    let has_body = body.is_some();
    let mut resp = Response::from_data(body.unwrap_or_default().into_bytes()).with_status_code(r.status);
    resp.add_header(header("Vary", "Origin"));
    if mcp || private_mcp || private_incident {
        resp.add_header(header("Cache-Control", "no-store"));
    }
    if let Some(o) = origin {
        resp.add_header(header("Access-Control-Allow-Origin", &o));
        resp.add_header(header("Access-Control-Allow-Credentials", "true"));
        resp.add_header(header(
            "Access-Control-Allow-Headers",
            "authorization, content-type, x-auth-mode, x-requested-with, mcp-protocol-version",
        ));
        resp.add_header(header("Access-Control-Allow-Methods", "GET, POST, PATCH, DELETE, OPTIONS"));
        resp.add_header(header("Access-Control-Max-Age", "600"));
    }
    if has_body {
        resp.add_header(header("Content-Type", "application/json"));
    }
    for (k, v) in &r.headers {
        resp.add_header(header(k, v));
    }
    let _ = rq.respond(resp);
}

fn header(k: &str, v: &str) -> Header {
    Header::from_bytes(k.as_bytes(), v.as_bytes()).expect("valid header")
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
