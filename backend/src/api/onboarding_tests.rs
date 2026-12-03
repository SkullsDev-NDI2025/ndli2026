use std::collections::HashMap;

use rusqlite::{params, Connection};
use serde_json::{json, Value};

use super::{profile, stats, views};
use crate::{db, http::Req};

fn database() -> Connection {
    let mut c = db::open(":memory:").unwrap();
    db::migrate(&mut c).unwrap();
    c.execute("INSERT INTO users (email, password_hash, display_name) VALUES ('test@example.test', 'test', 'Léa')", []).unwrap();
    c
}

fn request(body: Value) -> Req {
    Req {
        method: "PATCH".into(), path: vec!["me".into()], query: HashMap::new(),
        token: None, token_from_cookie: false, cookie_mode: false, csrf_header: false,
        body: serde_json::to_vec(&body).unwrap(),
    }
}

#[test]
fn completing_onboarding_requires_a_spot_and_does_not_require_consent() {
    let mut c = database();
    let initial = views::me(&c, 1).unwrap();
    assert_eq!(initial["onboarding_completed"], false);
    assert_eq!(initial["share_sessions"], false);
    assert_eq!(initial["health_consent"], false);

    let failed = profile::update(&mut c, 1, &request(json!({"share_sessions": true, "onboarding_completed": true})));
    assert_eq!(failed.err().unwrap().status, 400);
    assert_eq!(views::me(&c, 1).unwrap()["share_sessions"], false, "failed completion must roll back consent");

    c.execute("INSERT INTO spots (id, name, country, lat, lon) VALUES (10000, 'La Nord', 'FR', 43.67, -1.44)", []).unwrap();
    let result = profile::update(&mut c, 1, &request(json!({"favorite_spot_id": 10000, "share_sessions": false, "onboarding_completed": true}))).unwrap().body.unwrap();
    assert_eq!(result["favorite_spot"]["id"], 10000);
    assert_eq!(result["onboarding_completed"], true);
    assert_eq!(result["share_sessions"], false);
    assert_eq!(result["health_consent"], false);

    profile::update(&mut c, 1, &request(json!({"share_sessions": true}))).unwrap();
    let enabled = views::me(&c, 1).unwrap();
    assert_eq!(enabled["share_sessions"], true);
    assert_eq!(enabled["health_consent"], false);
    profile::update(&mut c, 1, &request(json!({"share_sessions": false}))).unwrap();
    let disabled = views::me(&c, 1).unwrap();
    assert_eq!(disabled["share_sessions"], false);
    assert_eq!(disabled["onboarding_completed"], true);
}

#[test]
fn association_statistics_exclude_opt_outs_before_applying_anonymity_threshold() {
    let c = database();
    c.execute("INSERT INTO spots (id, name, country, lat, lon) VALUES (10000, 'La Nord', 'FR', 43.67, -1.44)", []).unwrap();
    for id in 1..=6 {
        if id > 1 {
            c.execute("INSERT INTO users (id, email, password_hash, display_name) VALUES (?1, ?2, 'test', 'Surfeur')", params![id, format!("test{id}@example.test")]).unwrap();
        }
        if id <= 5 {
            c.execute("UPDATE users SET sessions_shared_at = '2026-12-04T00:00:00Z' WHERE id = ?1", [id]).unwrap();
        }
        c.execute("INSERT INTO surf_sessions (user_id, spot_id, session_date, duration_min) VALUES (?1, 10000, '2026-12-04', 90)", [id]).unwrap();
    }
    let result = stats::spots(&c).unwrap().body.unwrap();
    assert_eq!(result[0]["sessions"], 5);
    assert_eq!(result[0]["surfers"], 5);
    c.execute("UPDATE users SET sessions_shared_at = NULL WHERE id = 5", []).unwrap();
    assert_eq!(stats::spots(&c).unwrap().body.unwrap(), json!([]));
}

#[test]
fn migration_preserves_existing_accounts_without_granting_sharing_consent() {
    let mut c = db::open(":memory:").unwrap();
    c.execute_batch(include_str!("../../migrations/001_init.sql")).unwrap();
    c.execute_batch(include_str!("../../migrations/002_maquettes.sql")).unwrap();
    c.execute_batch(include_str!("../../migrations/003_spots_osm.sql")).unwrap();
    c.pragma_update(None, "user_version", 3).unwrap();
    c.execute("INSERT INTO users (email, password_hash, display_name, health_consent_at) VALUES ('existing@example.test', 'test', 'Léa', '2026-12-01T00:00:00Z')", []).unwrap();
    db::migrate(&mut c).unwrap();
    db::migrate(&mut c).unwrap();
    let me = views::me(&c, 1).unwrap();
    assert_eq!(me["onboarding_completed"], true);
    assert_eq!(me["share_sessions"], false);
    assert_eq!(me["health_consent"], true);
}
