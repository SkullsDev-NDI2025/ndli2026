//! Version terminal de l'app (défi « Votre application a un site. Donnez-lui un terminal »).
//! Mêmes données et mêmes vues JSON que l'API, rendues en texte de 80 colonnes pour curl.
//! Le reverse proxy du site web réécrit ici (`/tty/...`) les requêtes des clients en ligne de commande.

mod surf;
mod ui;

use std::{
    collections::HashMap,
    env,
    io::Cursor,
    sync::{
        atomic::{AtomicUsize, Ordering},
        Mutex, OnceLock, PoisonError,
    },
    thread,
    time::{Duration, Instant, SystemTime, UNIX_EPOCH},
};

use rusqlite::{params, Connection, OptionalExtension};
use serde_json::Value;
use tiny_http::{Header, Method, Request, Response, StatusCode};

use super::{spots, stats, views};
use crate::http::{self, ApiError, Req};
use ui::*;

/// Préfixe des routes terminal côté backend.
pub const PREFIX: &str = "/tty";

/// Adresse publique du site, affichée dans les commandes à copier.
fn base() -> &'static str {
    static BASE: OnceLock<String> = OnceLock::new();
    BASE.get_or_init(|| {
        env::var("TTY_PUBLIC_URL")
            .unwrap_or_else(|_| "https://laut.4loop.org".into())
            .trim_end_matches('/')
            .to_owned()
    })
}

fn host() -> &'static str {
    base().split_once("://").map_or(base(), |(_, h)| h)
}

fn cmd(path: &str) -> String {
    // Entre guillemets si l'URL contient "?" : zsh la prendrait pour un motif de fichiers.
    let q = if path.contains('?') { "\"" } else { "" };
    format!("{} {q}{}{path}{q}", dim("curl -sL"), col(FOAM, base()))
}

struct Screen {
    status: u16,
    text: String,
    anim: bool,
}

type Out = Result<Screen, ApiError>;

fn screen(text: String) -> Out {
    Ok(Screen { status: 200, text, anim: false })
}

pub fn serve(c: &mut Connection, mut rq: Request) {
    let client = client_ip(&rq);
    let out = match http::read(&mut rq) {
        Ok(req) => route(c, &req, &client).unwrap_or_else(error_screen),
        Err(e) => error_screen(e),
    };
    respond(rq, out);
}

fn route(c: &mut Connection, req: &Req, client: &str) -> Out {
    // req.path commence par "tty".
    let path: Vec<&str> = req.path.iter().skip(1).map(String::as_str).collect();
    let method = if req.method == "HEAD" { "GET" } else { req.method.as_str() };
    match (method, path.as_slice()) {
        ("GET", []) => {
            let anim = req.query.get("anim").is_none_or(|v| !matches!(v.as_str(), "0" | "false" | "off" | "non"));
            home(c, anim)
        }
        ("GET", ["welcome"]) => welcome(),
        ("GET", ["feed"]) => feed(c, req.q("before")?),
        ("GET", ["sessions", id]) => session(c, id_of(id)?),
        ("POST", ["sessions", id, "shaka"]) => shaka(c, id_of(id)?, client),
        (_, ["sessions", id, "shaka"]) => Err(ApiError::new(
            405,
            format!("Un shaka modifie les données : il s'envoie en POST.\ncurl -sL -X POST {}/sessions/{id}/shaka", base()),
        )),
        ("GET", ["spots"]) => spot_list(c, req.query.get("q").map(String::as_str)),
        ("GET", ["spots", id]) => spot(c, id_of(id)?),
        ("GET", ["stats"]) => stats_screen(c),
        ("GET", ["help" | "aide"]) => help(c),
        _ => Err(ApiError::not_found("page")),
    }
}

fn id_of(s: &str) -> Result<i64, ApiError> {
    s.parse().map_err(|_| ApiError::not_found("page"))
}

// ---------------------------------------------------------------------------
// Réponse HTTP
// ---------------------------------------------------------------------------

fn header(k: &str, v: &str) -> Header {
    Header::from_bytes(k.as_bytes(), v.as_bytes()).expect("valid header")
}

/// Animations en cours : chacune occupe un thread quelques secondes.
static ANIMATING: AtomicUsize = AtomicUsize::new(0);
const MAX_ANIMATIONS: usize = 32;

struct AnimSlot;

impl AnimSlot {
    fn take() -> Option<Self> {
        if ANIMATING.fetch_add(1, Ordering::SeqCst) < MAX_ANIMATIONS {
            Some(Self)
        } else {
            ANIMATING.fetch_sub(1, Ordering::SeqCst);
            None
        }
    }
}

impl Drop for AnimSlot {
    fn drop(&mut self) {
        ANIMATING.fetch_sub(1, Ordering::SeqCst);
    }
}

fn respond(rq: Request, s: Screen) {
    let headers = vec![
        header("Content-Type", "text/plain; charset=utf-8"),
        header("Cache-Control", "no-store"),
        header("X-Content-Type-Options", "nosniff"),
        // nginx : pas de tampon, l'animation arrive image par image.
        header("X-Accel-Buffering", "no"),
    ];
    if s.anim && *rq.method() == Method::Get {
        if let Some(slot) = AnimSlot::take() {
            let body = surf::stream(s.text);
            let len = body.len();
            let resp = Response::new(StatusCode(s.status), headers, body, Some(len), None)
                .with_chunked_threshold(usize::MAX);
            // Le worker (et sa connexion SQLite) est libéré pendant l'animation.
            thread::spawn(move || {
                let _slot = slot;
                let _ = rq.respond(resp);
            });
            return;
        }
    }
    let bytes = s.text.into_bytes();
    let len = bytes.len();
    let _ = rq.respond(Response::new(StatusCode(s.status), headers, Cursor::new(bytes), Some(len), None));
}

fn client_ip(rq: &Request) -> String {
    ["CF-Connecting-IP", "X-Real-IP"]
        .into_iter()
        .find_map(|h| http::header_value(rq, h))
        .map(|v| v.trim().to_owned())
        .or_else(|| rq.remote_addr().map(|a| a.ip().to_string()))
        .unwrap_or_default()
}

fn error_screen(e: ApiError) -> Screen {
    let (title, msg) = match e.status {
        404 => ("Rien ici, la vague est passée.", "Cette page n'existe pas, ou la session n'est pas publique.".to_owned()),
        405 => ("Mauvaise méthode", e.msg),
        429 => ("Doucement !", e.msg),
        400 | 413 => ("Requête invalide", e.msg),
        _ => ("Wipeout côté serveur", "Réessaie dans un instant.".to_owned()),
    };
    let mut p = Page::new(&format!("erreur {}", e.status));
    p.blank();
    p.line(&b(BAD, title));
    for l in msg.lines() {
        for l in wrap(&clean(l), IN) {
            p.line(&l);
        }
    }
    commands(&mut p);
    Screen { status: e.status, text: p.finish("", host()), anim: false }
}

// ---------------------------------------------------------------------------
// Mise en forme (comme mobile/src/lib/format.ts)
// ---------------------------------------------------------------------------

fn txt(v: &Value) -> String {
    clean(v.as_str().unwrap_or(""))
}

/// 90 → "1 h 30", 45 → "45 min"
fn duration(min: i64) -> String {
    match (min / 60, min % 60) {
        (0, m) => format!("{m} min"),
        (h, 0) => format!("{h} h"),
        (h, m) => format!("{h} h {m:02}"),
    }
}

/// "14:05" → "14 h 05", "08:00" → "8 h"
fn clock(hhmm: &str) -> String {
    let (h, m) = hhmm.split_once(':').unwrap_or((hhmm, "0"));
    let (h, m) = (h.parse::<u32>().unwrap_or(0), m.parse::<u32>().unwrap_or(0));
    if m == 0 { format!("{h} h") } else { format!("{h} h {m:02}") }
}

fn decimal(n: f64) -> String {
    format!("{n:.1}").replace('.', ",")
}

const WEEKDAYS: [&str; 7] = ["dimanche", "lundi", "mardi", "mercredi", "jeudi", "vendredi", "samedi"];
const MONTHS: [&str; 12] = [
    "janvier", "février", "mars", "avril", "mai", "juin", "juillet", "août", "septembre", "octobre", "novembre",
    "décembre",
];
const MONTHS_SHORT: [&str; 12] =
    ["janv.", "févr.", "mars", "avr.", "mai", "juin", "juil.", "août", "sept.", "oct.", "nov.", "déc."];

/// "2026-12-03" → (2026, 12, 3)
fn ymd(iso: &str) -> Option<(i64, usize, i64)> {
    let mut it = iso.splitn(3, '-').map(str::parse::<i64>);
    let (y, m, d) = (it.next()?.ok()?, it.next()?.ok()?, it.next()?.ok()?);
    (1..=12).contains(&m).then_some((y, m as usize, d))
}

/// Jours depuis le 1970-01-01 (algorithme de H. Hinnant).
fn days(y: i64, m: usize, d: i64) -> i64 {
    let m = m as i64;
    let y = if m <= 2 { y - 1 } else { y };
    let era = y.div_euclid(400);
    let yoe = y - era * 400;
    let doy = (153 * ((m + 9) % 12) + 2) / 5 + d - 1;
    era * 146_097 + yoe * 365 + yoe / 4 - yoe / 100 + doy - 719_468
}

fn today() -> i64 {
    SystemTime::now().duration_since(UNIX_EPOCH).map_or(0, |d| d.as_secs() as i64 / 86_400)
}

fn weekday(n: i64) -> &'static str {
    WEEKDAYS[(n + 4).rem_euclid(7) as usize]
}

/// "jeudi 3 décembre 2026"
fn long_date(iso: &str) -> String {
    match ymd(iso) {
        Some((y, m, d)) => format!("{} {d} {} {y}", weekday(days(y, m, d)), MONTHS[m - 1]),
        None => clean(iso),
    }
}

/// "aujourd'hui", "hier", "lundi", "dimanche 29 nov."
fn relative_day(iso: &str) -> String {
    let Some((y, m, d)) = ymd(iso) else { return clean(iso) };
    let n = days(y, m, d);
    match today() - n {
        0 => "aujourd'hui".into(),
        1 => "hier".into(),
        2..=6 => weekday(n).into(),
        _ => format!("{} {d} {}", weekday(n), MONTHS_SHORT[m - 1]),
    }
}

/// "ce matin à 8 h 10", "hier à 17 h 30"
fn when(s: &Value) -> String {
    let day = relative_day(s["session_date"].as_str().unwrap_or(""));
    let Some(start) = s["start_time"].as_str() else { return day };
    let hour: u32 = start.get(..2).and_then(|h| h.parse().ok()).unwrap_or(0);
    if day == "aujourd'hui" {
        let part = if hour < 12 { "ce matin" } else if hour < 18 { "cet après-midi" } else { "ce soir" };
        return format!("{part} à {}", clock(start));
    }
    format!("{day} à {}", clock(start))
}

const DIRS: [&str; 16] = [
    "nord", "nord-nord-est", "nord-est", "est-nord-est", "est", "est-sud-est", "sud-est", "sud-sud-est", "sud",
    "sud-sud-ouest", "sud-ouest", "ouest-sud-ouest", "ouest", "ouest-nord-ouest", "nord-ouest", "nord-nord-ouest",
];

fn compass(deg: f64) -> &'static str {
    DIRS[(deg.rem_euclid(360.0) / 22.5).round() as usize % 16]
}

const WAVE_LABEL: [&str; 5] = ["Plat", "Petit", "Correct", "Bien", "Épique"];

fn crowd_label(c: &str) -> &'static str {
    match c {
        "calm" => "Peu de monde",
        "ok" => "Du monde",
        _ => "Bondé",
    }
}

fn first_name(name: &str) -> &str {
    name.split(' ').next().unwrap_or(name)
}

/// ["Tom", "Inès", "Hugo"] → "Tom, Inès et Hugo"
fn join_names(names: &[String]) -> String {
    match names {
        [] => String::new(),
        [one] => one.clone(),
        [rest @ .., last] => format!("{} et {last}", rest.join(", ")),
    }
}

fn plural(n: i64, one: &str, many: &str) -> String {
    format!("{n} {}", if n > 1 { many } else { one })
}

// ---------------------------------------------------------------------------
// Données
// ---------------------------------------------------------------------------

struct Totals {
    spots: i64,
    sessions: i64,
    surfers: i64,
    minutes: i64,
    shakas: i64,
    terminal_shakas: i64,
}

fn totals(c: &Connection) -> rusqlite::Result<Totals> {
    c.query_row(
        "SELECT (SELECT count(*) FROM spots), (SELECT count(*) FROM surf_sessions), (SELECT count(*) FROM users),
                (SELECT coalesce(sum(duration_min), 0) FROM surf_sessions),
                (SELECT count(*) FROM shakas) + (SELECT count(*) FROM terminal_shakas),
                (SELECT count(*) FROM terminal_shakas)",
        [],
        |r| {
            Ok(Totals {
                spots: r.get(0)?,
                sessions: r.get(1)?,
                surfers: r.get(2)?,
                minutes: r.get(3)?,
                shakas: r.get(4)?,
                terminal_shakas: r.get(5)?,
            })
        },
    )
}

/// Session publique, vue par un anonyme (jamais de qualité de l'eau ni de santé).
fn public_session(c: &Connection, sid: i64) -> Result<Value, ApiError> {
    if !views::is_public(c, sid)? {
        return Err(ApiError::not_found("session"));
    }
    views::session(c, sid, 0)?.ok_or_else(|| ApiError::not_found("session"))
}

fn public_sessions(c: &Connection, sql_filter: &str, arg: i64, limit: i64) -> Result<Vec<Value>, ApiError> {
    let sql = format!(
        "SELECT s.id FROM surf_sessions s WHERE {} AND {sql_filter} ORDER BY s.id DESC LIMIT ?2",
        views::PUBLIC
    );
    let ids: Vec<i64> =
        c.prepare_cached(&sql)?.query_map(params![arg, limit], |r| r.get(0))?.collect::<Result<_, _>>()?;
    ids.into_iter().map(|id| public_session(c, id)).collect()
}

/// Identifiants réels à proposer dans les exemples.
fn example_ids(c: &Connection) -> (Option<i64>, Option<i64>) {
    let session = c
        .query_row(&format!("SELECT max(s.id) FROM surf_sessions s WHERE {}", views::PUBLIC), [], |r| r.get(0))
        .ok()
        .flatten();
    let spot = c
        .query_row(
            "SELECT id FROM spots ORDER BY (SELECT count(*) FROM surf_sessions s WHERE s.spot_id = spots.id) DESC,
                    name = 'La Nord' DESC, id LIMIT 1",
            [],
            |r| r.get(0),
        )
        .optional()
        .ok()
        .flatten();
    (session, spot)
}

// ---------------------------------------------------------------------------
// Écrans
// ---------------------------------------------------------------------------

const LOGO: [&str; 6] = [
    "██╗      █████╗ ██╗   ██╗████████╗",
    "██║     ██╔══██╗██║   ██║╚══██╔══╝",
    "██║     ███████║██║   ██║   ██║   ",
    "██║     ██╔══██║██║   ██║   ██║   ",
    "███████╗██║  ██║╚██████╔╝   ██║   ",
    "╚══════╝╚═╝  ╚═╝ ╚═════╝    ╚═╝   ",
];
const LOGO_COLORS: [u8; 6] = [87, 81, 45, 39, 33, 27];

const COMMANDS: [(&str, &str, &str); 9] = [
    ("GET", "/?anim=0", "Cet accueil, sans l'animation"),
    ("GET", "/welcome", "Pourquoi Laut : l'eau n'est pas toujours propre"),
    ("GET", "/feed", "Les dernières sessions publiques"),
    ("GET", "/sessions/<id>", "Une session : conditions, vagues, shakas"),
    ("POST", "/sessions/<id>/shaka", "Envoyer un shaka au surfeur, sans compte"),
    ("GET", "/spots?q=<nom>", "Les spots de surf, avec recherche"),
    ("GET", "/spots/<id>", "Fiche spot : les 7 derniers jours"),
    ("GET", "/stats", "Qualité de l'eau, agrégée pour l'association"),
    ("GET", "/help", "Toutes les commandes, avec des exemples"),
];

fn commands(p: &mut Page) {
    p.section("COMMANDES");
    p.line(&cmd(""));
    for (method, path, desc) in COMMANDS {
        let m = if method == "POST" { b(WARM, "POST") } else { b(GOOD, "GET ") };
        p.line(&format!("  {m} {} {desc}", col(SEA, &pad(path, 21))));
    }
}

fn post_shaka(id: &str) -> String {
    format!("{} {}", dim("curl -sL -X POST"), col(FOAM, &format!("{}/sessions/{id}/shaka", base())))
}

fn home(c: &Connection, anim: bool) -> Out {
    let t = totals(c)?;
    let mut p = Page::new("/");
    p.blank();
    let figure = |n: i64, label: &str| format!("{} {label}", b(WARM, &pad_left(&n.to_string(), 6)));
    let live = [
        dim("  EN DIRECT DE LA BASE"),
        figure(t.spots, "spots de surf"),
        figure(t.sessions, "sessions loggées"),
        figure(t.surfers, "surfeurs inscrits"),
        figure(t.minutes / 60, "heures dans l'eau"),
        format!("{} {}", figure(t.shakas, "shakas"), dim(&format!("(dont {} via curl)", t.terminal_shakas))),
    ];
    for ((logo, color), live) in LOGO.iter().zip(LOGO_COLORS).zip(live) {
        p.line(&format!(" {}  {live}", col(color, logo)));
    }
    p.blank();
    p.line(&b(WARM, "Logge tes sessions, protège ton spot."));
    p.line("Laut, c'est le carnet de surf qui aide à surveiller la qualité de l'eau.");
    p.line("Tes sessions aident l'asso partenaire à repérer où l'eau rend malade.");
    commands(&mut p);
    p.blank();
    p.line(&format!("{} {}", b(WARM, "Essaie :"), cmd("/feed")));
    Ok(Screen { status: 200, text: p.finish("/", host()), anim })
}

fn welcome() -> Out {
    let mut p = Page::new("/welcome");
    p.blank();
    p.line(&b(SEA, "L'eau où tu surfes n'est pas toujours propre."));
    p.blank();
    // Les trois maladies les plus fréquentes, comme sur l'écran d'accueil de l'app.
    let cards = [("~ 9 ~", "Otites"), ("°oO°o", "Gastro"), (".:*:.", "Irritations")];
    let row = |f: &dyn Fn(&str, &str) -> String| cards.iter().map(|(i, l)| f(i, l)).collect::<Vec<_>>().join("  ");
    p.line(&row(&|_, _| col(FRAME, &format!("╭{}╮", "─".repeat(22)))));
    p.line(&row(&|i, _| format!("{}{}{}", col(FRAME, "│"), b(WARM, &center(i, 22)), col(FRAME, "│"))));
    p.line(&row(&|_, l| format!("{}{}{}", col(FRAME, "│"), strong(&center(l, 22)), col(FRAME, "│"))));
    p.line(&row(&|_, _| col(FRAME, &format!("╰{}╯", "─".repeat(22)))));
    p.blank();
    p.line(&strong("Plus d'un tiers des surfeurs interrogés ont déjà été malades"));
    p.line(&strong("après une session."));
    p.blank();
    // 19 surfeurs, dont 7 malades (plus d'un tiers).
    for part in [" o  ", "/|\\ ", "/ \\ "] {
        let people: String =
            (0..19).map(|i| if i < 7 { col(BAD, part) } else { col(SEA, part) }).collect();
        p.line(&people);
    }
    p.line(&dim("Enquête Surfrider Europe, 2020, 1 770 répondants"));
    p.blank();
    p.line("En cause : pollutions bactériologiques, chimiques, et déchets.");
    p.line("Oui, même une cuvette de toilettes.");
    p.section("CE QUE FAIT LAUT");
    for (title, desc) in [
        ("Ton spot, avant d'y aller", "Houle, vent et marée sur ton spot favori."),
        ("Tes sessions, avec tes potes", "Un carnet simple et des shakas. Pas de classement."),
        ("Une eau mieux surveillée", "Tes signalements rejoignent les données de l'asso,"),
    ] {
        p.line(&format!("{} {}", col(SEA, "▸"), strong(title)));
        p.line(&format!("  {desc}"));
    }
    p.line("  sans afficher ta santé à personne.");
    p.blank();
    p.line(&b(WARM, "Logge tes sessions, signale ce que tu vois."));
    p.line(&format!("{} {}", dim("Suite :"), cmd("/feed")));
    screen(p.finish("/welcome", host()))
}

/// Carte de session, comme dans le feed de l'app.
fn card(p: &mut Page, s: &Value) {
    let id = s["id"].as_i64().unwrap_or(0);
    let name = ellipsize(&txt(&s["user"]["display_name"]), 40);
    let left = format!("{} {}", b(WARM, &format!("#{id:<3}")), strong(&name));
    let right = format!("{} {}", b(SEA, &duration(s["duration_min"].as_i64().unwrap_or(0))), dim("dans l'eau"));
    p.line(&spread(&left, &right, IN));

    let spot = &s["spot"];
    let mut place = col(SEA, &txt(&spot["name"]));
    if let Some(region) = spot["region"].as_str() {
        place += &dim(&format!(", {}", clean(region)));
    }
    p.line(&format!("     {place} {} {}", dim("·"), when(s)));
    if let Some(title) = s["title"].as_str() {
        p.line(&format!("     {}", italic(&format!("« {} »", ellipsize(&clean(title), 64)))));
    }

    let mut tags = Vec::new();
    if let Some(q) = s["wave_quality"].as_i64() {
        tags.push(format!("Vagues {} {}", dots(q, WARM), WAVE_LABEL[(q.clamp(1, 5) - 1) as usize]));
    }
    if let Some(crowd) = s["crowd"].as_str() {
        tags.push(crowd_label(crowd).to_owned());
    }
    let cond = &s["conditions"];
    if let (Some(h), Some(per)) = (cond["swell_height_m"].as_f64(), cond["swell_period_s"].as_f64()) {
        tags.push(format!("Houle {} m · {} s", decimal(h), per.round()));
    }
    let shakas = s["shakas"]["count"].as_i64().unwrap_or(0);
    let tags = format!("     {}", tags.join(&dim("  ·  ")));
    p.line(&spread(&tags, &col(WARM, &plural(shakas, "shaka", "shakas")), IN));
}

fn feed(c: &Connection, before: Option<i64>) -> Out {
    const PAGE: i64 = 5;
    let list = public_sessions(c, "s.id < ?1", before.unwrap_or(i64::MAX), PAGE)?;
    let mut p = Page::new("/feed");
    p.section("SESSIONS PUBLIQUES RÉCENTES");
    if list.is_empty() {
        p.blank();
        p.line("Pas encore de session publique ici.");
        p.line(&dim("Active « Profil public » dans les réglages du profil de l'app."));
    }
    for (i, s) in list.iter().enumerate() {
        p.blank();
        card(&mut p, s);
        if i + 1 < list.len() {
            p.blank();
            p.line(&col(238, &"┄".repeat(IN)));
        }
    }
    p.blank();
    if let Some(first) = list.first().and_then(|s| s["id"].as_i64()) {
        p.line(&format!("{} {}", dim("Détail   :"), cmd(&format!("/sessions/{first}"))));
        p.line(&format!("{} {}", dim("Shaka    :"), post_shaka(&first.to_string())));
    }
    if list.len() as i64 == PAGE {
        if let Some(last) = list.last().and_then(|s| s["id"].as_i64()) {
            p.line(&format!("{} {}", dim("Plus loin:"), cmd(&format!("/feed?before={last}"))));
        }
    }
    screen(p.finish("/feed", host()))
}

fn session_body(p: &mut Page, s: &Value) {
    let id = s["id"].as_i64().unwrap_or(0);
    let spot = &s["spot"];
    let title = s["title"].as_str().map(clean).unwrap_or_else(|| format!("Session à {}", txt(&spot["name"])));
    p.blank();
    p.line(&b(SEA, &ellipsize(&title, IN)));
    let mut by = format!("par {}", txt(&s["user"]["display_name"]));
    by += &format!(" · {}", long_date(s["session_date"].as_str().unwrap_or("")));
    if let Some(start) = s["start_time"].as_str() {
        by += &format!(" à {}", clock(start));
    }
    p.line(&dim(&ellipsize(&by, IN)));
    let tagged: Vec<String> =
        s["tagged"].as_array().into_iter().flatten().map(|u| first_name(&txt(&u["display_name"])).to_owned()).collect();
    if !tagged.is_empty() {
        p.line(&dim(&ellipsize(&format!("avec {}", join_names(&tagged)), IN)));
    }

    p.section("LE SPOT");
    let mut place = strong(&txt(&spot["name"]));
    if let Some(region) = spot["region"].as_str() {
        place += &format!(" {} {}", dim("—"), clean(region));
    }
    p.line(&format!("{place} {}", dim(&format!("({})", txt(&spot["country"])))));
    if let Some(spot_id) = spot["id"].as_i64() {
        p.line(&format!("{} {}", dim("Fiche :"), cmd(&format!("/spots/{spot_id}"))));
    }

    p.section("DANS L'EAU");
    let minutes = s["duration_min"].as_i64().unwrap_or(0);
    p.line(&format!("{}  {}", pad("Durée", 12), b(SEA, &duration(minutes))));
    let cond = &s["conditions"];
    let f = |k: &str| cond[k].as_f64();
    if let Some(h) = f("swell_height_m") {
        let mut l = format!("{} m", decimal(h));
        if let Some(per) = f("swell_period_s") {
            l += &format!(" · {} s", per.round());
        }
        if let Some(dir) = f("swell_direction_deg") {
            l += &format!(" · {}", compass(dir));
        }
        p.line(&format!("{}  {}", pad("Houle", 12), l));
    }
    if let Some(wind) = f("wind_speed_kmh") {
        let dir = f("wind_direction_deg").map_or(String::new(), |d| format!(" · {}", compass(d)));
        p.line(&format!("{}  {} km/h{dir}", pad("Vent", 12), wind.round()));
    }
    let temps: Vec<String> = [("Eau", f("water_temp_c")), ("Air", f("air_temp_c"))]
        .into_iter()
        .filter_map(|(k, v)| v.map(|v| format!("{k} {} °C", v.round())))
        .collect();
    if !temps.is_empty() {
        p.line(&format!("{}  {}", pad("Températures", 12), temps.join(&dim("  ·  "))));
    }

    p.section("RAPPORT DE SPOT");
    match s["wave_quality"].as_i64() {
        Some(q) => p.line(&format!(
            "{}  {} {} {}",
            pad("Vagues", 12),
            dots(q, WARM),
            strong(WAVE_LABEL[(q.clamp(1, 5) - 1) as usize]),
            dim(&format!("({q}/5)"))
        )),
        None => p.line(&format!("{}  {}", pad("Vagues", 12), dim("pas noté"))),
    }
    let crowd = s["crowd"].as_str();
    let options = [("calm", "Calme"), ("ok", "Ça va"), ("crowded", "Bondé")]
        .map(|(k, l)| if crowd == Some(k) { b(WARM, &format!("[{l}]")) } else { dim(&format!(" {l} ")) });
    p.line(&format!("{}  {}", pad("Affluence", 12), options.join(" ")));
    if let Some(notes) = s["notes"].as_str() {
        p.blank();
        for l in wrap(&clean(notes), IN - 2).into_iter().take(6) {
            p.line(&italic(&format!("  {l}")));
        }
    }

    p.section("SHAKAS");
    let shakas = &s["shakas"];
    let count = shakas["count"].as_i64().unwrap_or(0);
    let terminal = shakas["terminal"].as_i64().unwrap_or(0);
    let names: Vec<String> = shakas["recent"]
        .as_array()
        .into_iter()
        .flatten()
        .map(|u| first_name(&txt(&u["display_name"])).to_owned())
        .collect();
    let mut l = format!("{} {}", b(WARM, &count.to_string()), if count > 1 { "shakas" } else { "shaka" });
    if terminal > 0 {
        l += &dim(&format!("  (dont {terminal} depuis un terminal)"));
    }
    p.line(&l);
    if count > 0 {
        p.line(&meter(count as f64, (count.max(10)) as f64, 40, WARM));
    }
    if !names.is_empty() {
        p.line(&dim(&ellipsize(&format!("de {}", join_names(&names)), IN)));
    }
    p.blank();
    p.line(&format!("{} {}", dim("Envoie le tien :"), post_shaka(&id.to_string())));
    p.line(&format!("{} {}", dim("Sur l'app web  :"), col(FOAM, &format!("{}/sessions/{id}", base()))));
}

fn session(c: &Connection, sid: i64) -> Out {
    let s = public_session(c, sid)?;
    let mut p = Page::new(&format!("/sessions/{sid}"));
    session_body(&mut p, &s);
    screen(p.finish("/feed", host()))
}

/// "SHAKA!" en police figlet standard, lettre par lettre.
fn shaka_art() -> Vec<String> {
    const S: [&str; 5] = [" ____  ", "/ ___| ", "\\___ \\ ", " ___) |", "|____/ "];
    const H: [&str; 5] = [" _   _ ", "| | | |", "| |_| |", "|  _  |", "|_| |_|"];
    const A: [&str; 5] = ["    _    ", "   / \\   ", "  / _ \\  ", " / ___ \\ ", "/_/   \\_\\"];
    const K: [&str; 5] = [" _  __", "| |/ /", "| ' / ", "| . \\ ", "|_|\\_\\"];
    const BANG: [&str; 5] = [" _ ", "| |", "| |", "|_|", "(_)"];
    (0..5).map(|r| [S[r], H[r], A[r], K[r], A[r], BANG[r]].join(" ")).collect()
}

/// Un shaka par minute, par session et par adresse : de quoi faire plaisir sans gonfler les compteurs.
fn shaka_allowed(client: &str, sid: i64) -> bool {
    const WINDOW: Duration = Duration::from_secs(60);
    static RECENT: OnceLock<Mutex<HashMap<(String, i64), Instant>>> = OnceLock::new();
    let mut recent = RECENT.get_or_init(Default::default).lock().unwrap_or_else(PoisonError::into_inner);
    let now = Instant::now();
    recent.retain(|_, t| now.duration_since(*t) < WINDOW);
    let key = (client.to_owned(), sid);
    if recent.len() >= 10_000 || recent.contains_key(&key) {
        return false;
    }
    recent.insert(key, now);
    true
}

fn shaka(c: &mut Connection, sid: i64, client: &str) -> Out {
    let s = public_session(c, sid)?;
    if !shaka_allowed(client, sid) {
        return Err(ApiError::new(
            429,
            format!(
                "Tu as déjà envoyé un shaka à cette session il y a moins d'une minute.\nCompteur actuel : {}. Voir : curl -sL {}/sessions/{sid}",
                s["shakas"]["count"].as_i64().unwrap_or(0),
                base()
            ),
        ));
    }
    c.execute("INSERT INTO terminal_shakas (session_id) VALUES (?1)", [sid])?;
    let s = public_session(c, sid)?;
    let name = ellipsize(first_name(&txt(&s["user"]["display_name"])), 16);
    let count = s["shakas"]["count"].as_i64().unwrap_or(0);

    let mut p = Page::new(&format!("POST /sessions/{sid}/shaka"));
    p.blank();
    let text = [
        b(WARM, &format!("Envoyé à {name} !")),
        String::new(),
        "Sa session compte maintenant".to_owned(),
        format!("{}.", b(WARM, &plural(count, "shaka", "shakas"))),
        dim("Visible aussi dans l'app."),
    ];
    for (i, (art, t)) in shaka_art().iter().zip(text).enumerate() {
        p.line(&format!("{}  {t}", b([226, 220, 214, 208, 202][i], art)));
    }
    p.rule();
    session_body(&mut p, &s);
    screen(p.finish("/feed", host()))
}

fn spot_list(c: &Connection, q: Option<&str>) -> Out {
    const LIMIT: usize = 15;
    let needle = q.map(|q| spots::fold(q.trim())).filter(|q| !q.is_empty());
    let mut rows: Vec<(i64, String, Option<String>, i64)> = c
        .prepare_cached(
            "SELECT sp.id, sp.name, sp.region,
                    (SELECT count(*) FROM surf_sessions s
                     WHERE s.spot_id = sp.id AND s.session_date >= date('now', '-30 days'))
             FROM spots sp",
        )?
        .query_map([], |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?, r.get(3)?)))?
        .collect::<Result<_, _>>()?;
    let total = rows.len();
    if let Some(n) = &needle {
        rows.retain(|(_, name, region, _)| {
            spots::fold(&format!("{name} {}", region.as_deref().unwrap_or(""))).contains(n.as_str())
        });
    }
    rows.sort_by(|a, b| b.3.cmp(&a.3).then_with(|| spots::fold(&a.1).cmp(&spots::fold(&b.1))));
    let max = rows.iter().map(|r| r.3).max().unwrap_or(0).max(1);

    let mut p = Page::new("/spots");
    let title = match q.map(clean).filter(|q| !q.is_empty()) {
        Some(q) => format!("SPOTS : « {} »", ellipsize(&q, 30)),
        None => "LES SPOTS LES PLUS SURFÉS".into(),
    };
    p.section(&title);
    p.line(&dim(&format!("{total} spots en France, métropole et outre-mer.")));
    p.blank();
    if rows.is_empty() {
        p.line("Aucun spot ne correspond. Essaie /spots?q=biarritz");
    } else {
        p.line(&dim(&format!("{:>4}  {}  {}  SESSIONS (30 J)", "ID", pad("SPOT", 24), pad("RÉGION", 26))));
        for (id, name, region, n) in rows.iter().take(LIMIT) {
            p.line(&format!(
                "{}  {}  {}  {} {}",
                b(WARM, &pad_left(&id.to_string(), 4)),
                col(SEA, &pad(&ellipsize(&clean(name), 24), 24)),
                pad(&ellipsize(&clean(region.as_deref().unwrap_or("")), 26), 26),
                meter(*n as f64, max as f64, 10, SEA),
                pad_left(&n.to_string(), 3),
            ));
        }
        if rows.len() > LIMIT {
            p.line(&dim(&format!("… et {} autres : affine avec ?q=", rows.len() - LIMIT)));
        }
    }
    p.blank();
    if let Some((id, ..)) = rows.first() {
        p.line(&format!("{} {}", dim("Fiche spot :"), cmd(&format!("/spots/{id}"))));
    }
    p.line(&format!("{} {}", dim("Chercher   :"), cmd("/spots?q=biarritz")));
    screen(p.finish("/spots", host()))
}

fn spot(c: &Connection, id: i64) -> Out {
    let v = spots::get(c, id)?.body.unwrap_or(Value::Null);
    let mut p = Page::new(&format!("/spots/{id}"));
    p.blank();
    p.line(&b(SEA, &ellipsize(&txt(&v["name"]), IN)));
    let mut sub = v["region"].as_str().map(clean).unwrap_or_default();
    if !sub.is_empty() {
        sub += ", ";
    }
    sub += &txt(&v["country"]);
    if let (Some(lat), Some(lon)) = (v["lat"].as_f64(), v["lon"].as_f64()) {
        sub += &format!(" · {lat:.3}, {lon:.3}");
    }
    p.line(&dim(&sub));

    let week = &v["last_7_days"];
    let n = week["sessions"].as_i64().unwrap_or(0);
    p.section("LES 7 DERNIERS JOURS");
    p.line(&format!("{}  {}", pad("Sessions", 16), b(WARM, &n.to_string())));
    match week["avg_wave_quality"].as_f64() {
        Some(q) => p.line(&format!(
            "{}  {} {} {}",
            pad("Vagues", 16),
            dots(q.round() as i64, WARM),
            strong(&decimal(q)),
            dim("/ 5 en moyenne")
        )),
        None => p.line(&format!("{}  {}", pad("Vagues", 16), dim("pas encore de note"))),
    }
    let crowd = &week["crowd"];
    let max = ["calm", "ok", "crowded"].iter().filter_map(|k| crowd[k].as_i64()).max().unwrap_or(0).max(1);
    for (i, (k, label)) in [("calm", "Calme"), ("ok", "Ça va"), ("crowded", "Bondé")].iter().enumerate() {
        let count = crowd[k].as_i64().unwrap_or(0);
        p.line(&format!(
            "{}  {} {} {}",
            pad(if i == 0 { "Affluence" } else { "" }, 16),
            pad(label, 6),
            meter(count as f64, max as f64, 30, SEA),
            count
        ));
    }

    let recent = public_sessions(c, "s.spot_id = ?1", id, 3)?;
    p.section("SESSIONS PUBLIQUES ICI");
    if recent.is_empty() {
        p.line(&dim("Aucune pour l'instant. Sois le premier à la logger !"));
    }
    for s in &recent {
        let sid = s["id"].as_i64().unwrap_or(0);
        let mut l = format!(
            "{} {} {} {}",
            b(WARM, &format!("#{sid:<3}")),
            pad(&ellipsize(&txt(&s["user"]["display_name"]), 22), 22),
            pad(&relative_day(s["session_date"].as_str().unwrap_or("")), 18),
            pad(&duration(s["duration_min"].as_i64().unwrap_or(0)), 8),
        );
        if let Some(q) = s["wave_quality"].as_i64() {
            l += &dots(q, WARM);
        }
        p.line(&l);
    }
    p.blank();
    if let Some(osm) = v["osm_ref"].as_str() {
        p.line(&dim(&format!("© les contributeurs OpenStreetMap · openstreetmap.org/{}", clean(osm))));
    }
    p.line(&format!("{} {}", dim("Tous les spots :"), cmd("/spots")));
    screen(p.finish("/spots", host()))
}

/// "2026-12" → "déc. 2026"
fn month(ym: &str) -> String {
    match ym.split_once('-').and_then(|(y, m)| Some((y, m.parse::<usize>().ok()?))) {
        Some((y, m)) if (1..=12).contains(&m) => format!("{} {}", MONTHS_SHORT[m - 1], clean(y)),
        _ => clean(ym),
    }
}

fn percent(n: i64, d: i64) -> f64 {
    if d > 0 { n as f64 * 100.0 / d as f64 } else { 0.0 }
}

fn stats_screen(c: &Connection) -> Out {
    let t = totals(c)?;
    let rows = stats::spots(c)?.body.unwrap_or(Value::Null);
    let rows = rows.as_array().cloned().unwrap_or_default();

    let mut p = Page::new("/stats");
    p.section("LA BASE EN CHIFFRES");
    let cells = [
        (t.sessions, "sessions"),
        (t.surfers, "surfeurs"),
        (t.minutes / 60, "heures à l'eau"),
        (t.spots, "spots"),
    ];
    p.line(&cells.iter().map(|(n, _)| b(WARM, &center(&n.to_string(), 19))).collect::<String>());
    p.line(&cells.iter().map(|(_, l)| dim(&center(l, 19))).collect::<String>());

    p.section("QUALITÉ DE L'EAU ET SANTÉ, PAR SPOT ET PAR MOIS");
    p.line(&dim("Ce que reçoit l'association partenaire. Une ligne n'est publiée qu'à partir"));
    p.line(&dim("de 5 surfeurs distincts ayant accepté le partage (k-anonymat)."));
    p.blank();
    if rows.is_empty() {
        p.line("Pas encore assez de données publiables.");
        p.line(&format!("Chaque session loggée nous en rapproche : {}", b(WARM, "à l'eau !")));
    } else {
        p.line(&dim(&format!(
            "{}  {}  {}  {}  {}",
            pad("MOIS", 9),
            pad("SPOT", 18),
            pad_left("SESS.", 5),
            pad("EAU SALE", 16),
            "SYMPTÔMES"
        )));
        for r in rows.iter().take(15) {
            let sessions = r["sessions"].as_i64().unwrap_or(0);
            let dirty = percent(r["dirty_water_reports"].as_i64().unwrap_or(0), sessions);
            let sick =
                percent(r["sessions_with_symptoms"].as_i64().unwrap_or(0), r["health_answered"].as_i64().unwrap_or(0));
            p.line(&format!(
                "{}  {}  {}  {} {}  {} {}",
                pad(&month(r["month"].as_str().unwrap_or("")), 9),
                col(SEA, &pad(&ellipsize(&txt(&r["spot_name"]), 18), 18)),
                pad_left(&sessions.to_string(), 5),
                meter(dirty, 100.0, 10, BAD),
                pad_left(&format!("{dirty:.0} %"), 5),
                meter(sick, 100.0, 10, WARM),
                pad_left(&format!("{sick:.0} %"), 5),
            ));
        }
    }
    p.blank();
    p.line(&dim("La qualité de l'eau et la santé ne sont jamais affichées par session."));
    screen(p.finish("/stats", host()))
}

fn help(c: &Connection) -> Out {
    let (session, spot) = example_ids(c);
    let mut p = Page::new("/help");
    commands(&mut p);
    p.section("EXEMPLES, DANS L'ORDRE");
    let session = session.map_or("1".to_owned(), |s| s.to_string());
    let examples = [
        ("Le pourquoi", cmd("/welcome")),
        ("Les dernières sessions", cmd("/feed")),
        ("Une session", cmd(&format!("/sessions/{session}"))),
        ("Un shaka !", post_shaka(&session)),
        ("Chercher un spot", cmd("/spots?q=hossegor")),
        ("Fiche spot", cmd(&format!("/spots/{}", spot.unwrap_or(1)))),
        ("Pour l'asso", cmd("/stats")),
    ];
    for (label, command) in examples {
        p.line(&dim(&format!("# {label}")));
        p.line(&command);
    }
    p.blank();
    p.line(&dim("Un navigateur voit le site web normal à la même adresse."));
    p.line(&dim("Un shaka envoyé ici apparaît aussi dans l'app, et inversement."));
    screen(p.finish("/help", host()))
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::db;

    fn database() -> Connection {
        let mut c = db::open(":memory:").unwrap();
        db::migrate(&mut c).unwrap();
        c.execute_batch(
            "INSERT INTO users (id, email, password_hash, display_name) VALUES (1, 'a@ex.test', 'x', 'Léa Roux 🌊\x1b[31m');
             INSERT INTO surf_sessions (id, user_id, spot_id, session_date, start_time, duration_min, title, notes,
                                        crowd, wave_quality, swell_height_m, swell_period_s, visibility)
             VALUES (1, 1, 15, date('now'), '14:00', 90, 'Session de l''après-midi', 'Sets réguliers sur le pic de droite.',
                     'ok', 4, 1.4, 11, 'public'),
                    (2, 1, 15, date('now'), NULL, 45, NULL, NULL, NULL, NULL, NULL, NULL, 'private');
             WITH RECURSIVE n(v) AS (SELECT 10 UNION ALL SELECT v + 1 FROM n WHERE v < 14)
             INSERT INTO users (id, email, password_hash, display_name, sessions_shared_at)
             SELECT v, v || '@ex.test', 'x', 'Surfeur ' || v, '2026-01-01' FROM n;
             INSERT INTO surf_sessions (user_id, spot_id, session_date, duration_min, water_dirty, health_status)
             SELECT id, 15, date('now'), 60, id % 2, 'ok' FROM users WHERE id >= 10;
             INSERT INTO users (id, email, password_hash, display_name, public_profile_at)
             VALUES (20, 'pub@ex.test', 'x', 'Tom Public', '2026-01-01');
             INSERT INTO surf_sessions (id, user_id, spot_id, session_date, duration_min) VALUES (30, 20, 1, date('now'), 50);
             INSERT INTO surf_sessions (id, user_id, spot_id, session_date, duration_min, visibility)
             VALUES (31, 20, 1, date('now'), 50, 'private');",
        )
        .unwrap();
        c
    }

    fn request(method: &str, path: &str) -> Req {
        let (path, query) = path.split_once('?').unwrap_or((path, ""));
        Req {
            method: method.into(),
            path: format!("tty{path}").split('/').filter(|s| !s.is_empty()).map(str::to_owned).collect(),
            query: query.split('&').filter_map(|kv| kv.split_once('=')).map(|(k, v)| (k.into(), v.into())).collect(),
            token: None,
            token_from_cookie: false,
            cookie_mode: false,
            csrf_header: false,
            body: Vec::new(),
        }
    }

    fn get(c: &mut Connection, method: &str, path: &str) -> Screen {
        route(c, &request(method, path), "1.2.3.4").unwrap_or_else(error_screen)
    }

    fn assert_80_columns(s: &Screen) {
        for line in s.text.lines() {
            assert_eq!(width(line), W, "{line}");
            assert!(!line.contains("\x1b[31m"), "escape injected from user data: {line}");
        }
    }

    #[test]
    fn every_screen_is_exactly_80_columns() {
        let mut c = database();
        for path in ["/", "/?anim=0", "/welcome", "/feed", "/sessions/1", "/spots", "/spots?q=hoss", "/spots/15", "/stats", "/help", "/nope", "/sessions/2", "/feed?before=x"] {
            let s = get(&mut c, "GET", path);
            assert_80_columns(&s);
        }
        assert!(get(&mut c, "GET", "/").anim);
        assert_eq!(get(&mut c, "GET", "/sessions/30").status, 200, "public account: sessions visible to guests");
        assert_eq!(get(&mut c, "GET", "/sessions/31").status, 404, "private session of a public account");
        assert!(get(&mut c, "GET", "/feed").text.contains("Tom Public"));
        c.execute("UPDATE users SET public_profile_at = NULL WHERE id = 20", []).unwrap();
        assert_eq!(get(&mut c, "GET", "/sessions/30").status, 404, "account made private again");
        assert!(get(&mut c, "GET", "/stats").text.contains("SYMPTÔMES"), "k-anonymous rows are listed");
        assert!(!get(&mut c, "GET", "/?anim=0").anim);
        assert_eq!(get(&mut c, "GET", "/sessions/2").status, 404, "private sessions stay hidden");
    }

    #[test]
    fn shaka_changes_state_and_is_rate_limited() {
        let mut c = database();
        let s = get(&mut c, "POST", "/sessions/1/shaka");
        assert_eq!(s.status, 200);
        assert_80_columns(&s);
        assert_eq!(views::session(&c, 1, 1).unwrap().unwrap()["shakas"]["count"], 1, "visible in the app");
        assert_eq!(get(&mut c, "POST", "/sessions/1/shaka").status, 429);
        assert_eq!(get(&mut c, "GET", "/sessions/1/shaka").status, 405);
        assert_eq!(get(&mut c, "POST", "/sessions/2/shaka").status, 404);
    }

    #[test]
    fn dates_are_french() {
        assert_eq!(long_date("2026-12-03"), "jeudi 3 décembre 2026");
        assert_eq!(duration(90), "1 h 30");
        assert_eq!(clock("08:00"), "8 h");
    }
}
