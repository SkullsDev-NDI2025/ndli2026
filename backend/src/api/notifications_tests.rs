use std::collections::HashMap;
use rusqlite::Connection;
use serde_json::{json, Value};
use super::{notifications, reactions, sessions, social};
use crate::{db, http::Req};

fn database() -> Connection {
    let mut c = db::open(":memory:").unwrap();
    db::migrate(&mut c).unwrap();
    for id in 1..=3 {
        c.execute("INSERT INTO users(id,email,password_hash,display_name) VALUES (?1,?2,'test','Surfeur')",
            rusqlite::params![id, format!("test{id}@example.test")]).unwrap();
    }
    c.execute("INSERT INTO spots(id,name,country,lat,lon) VALUES (10000,'La Nord','FR',43.67,-1.44)", []).unwrap();
    c.execute("INSERT INTO surf_sessions(id,user_id,spot_id,session_date,duration_min,visibility) VALUES (1,1,10000,date('now'),90,'public')", []).unwrap();
    c
}
fn req(body: Value) -> Req {
    Req { method: "POST".into(), path: vec![], query: HashMap::new(), token: None,
        token_from_cookie: false, cookie_mode: false, csrf_header: false, body: serde_json::to_vec(&body).unwrap() }
}
fn list(c: &mut Connection, uid: i64) -> Value {
    notifications::list(c, uid, &req(json!({}))).unwrap().body.unwrap()
}
fn count(c: &mut Connection, uid: i64) -> i64 {
    notifications::unread_count(c, uid).unwrap().body.unwrap()["unread_count"].as_i64().unwrap()
}
fn comment(c: &mut Connection, actor: i64) -> i64 {
    reactions::create(c, actor, 1, &req(json!({"body":"Belle session !"}))).unwrap().body.unwrap()["id"].as_i64().unwrap()
}

#[test]
fn social_events_are_private_idempotent_and_removed_with_their_source() {
    let mut c = database();
    reactions::shaka(&mut c, 2, 1).unwrap();
    reactions::shaka(&mut c, 2, 1).unwrap();
    assert_eq!(count(&mut c, 1), 1);
    let notification = list(&mut c, 1)["items"][0]["id"].as_i64().unwrap();
    assert_eq!(count(&mut c, 2), 0);
    assert_eq!(notifications::mark_read(&mut c, 2, notification).err().unwrap().status, 404);
    notifications::mark_read(&mut c, 1, notification).unwrap();
    notifications::mark_read(&mut c, 1, notification).unwrap();
    assert_eq!(count(&mut c, 1), 0);
    reactions::unshaka(&mut c, 2, 1).unwrap();
    assert_eq!(list(&mut c, 1)["items"].as_array().unwrap().len(), 0);
    comment(&mut c, 1); // Pas d'auto-notification.
    assert_eq!(count(&mut c, 1), 0);
    let cid = comment(&mut c, 2);
    assert_eq!(list(&mut c, 1)["items"][0]["kind"], "comment");
    reactions::delete(&mut c, 2, cid).unwrap();
    assert_eq!(count(&mut c, 1), 0);
    comment(&mut c, 2);
    c.execute("DELETE FROM users WHERE id=2", []).unwrap();
    assert_eq!(count(&mut c, 1), 0);
}

#[test]
fn tags_preserve_read_state_on_edits_and_follow_session_lifecycle() {
    let mut c = database();
    c.execute("INSERT INTO follows(follower_id,followee_id) VALUES(1,2),(2,1)", []).unwrap();
    c.execute("DELETE FROM notifications", []).unwrap();
    let edit = req(json!({"tagged_user_ids":[2]}));
    sessions::update(&mut c, 1, 1, &edit).unwrap();
    let first = list(&mut c, 2)["items"][0].clone();
    assert_eq!(first["kind"], "tag");
    let id = first["id"].as_i64().unwrap();
    notifications::mark_read(&mut c, 2, id).unwrap();
    sessions::update(&mut c, 1, 1, &edit).unwrap();
    assert_eq!(count(&mut c, 2), 0);
    assert_eq!(list(&mut c, 2)["items"][0]["id"], id);
    sessions::update(&mut c, 1, 1, &req(json!({"tagged_user_ids":[]}))).unwrap();
    assert!(list(&mut c, 2)["items"].as_array().unwrap().is_empty());
    // Une opération refusée ne laisse pas de notification créée dans sa transaction.
    assert!(sessions::update(&mut c, 1, 1, &req(json!({"tagged_user_ids":[2,3]}))).is_err());
    assert_eq!(count(&mut c, 2), 0);
    sessions::update(&mut c, 1, 1, &edit).unwrap();
    c.execute("DELETE FROM surf_sessions WHERE id=1", []).unwrap();
    assert_eq!(count(&mut c, 2), 0);
}

#[test]
fn pagination_and_read_all_do_not_mark_newer_notifications() {
    let mut c = database();
    for _ in 0..31 { comment(&mut c, 2); }
    let first = list(&mut c, 1);
    assert_eq!(first["items"].as_array().unwrap().len(), 30);
    let cursor = first["next_before"].as_i64().unwrap();
    let mut next = req(json!({})); next.query.insert("before".into(), cursor.to_string());
    let second = notifications::list(&mut c, 1, &next).unwrap().body.unwrap();
    assert_eq!(second["items"].as_array().unwrap().len(), 1);
    assert_eq!(second["next_before"], Value::Null);
    let through = first["items"][0]["id"].as_i64().unwrap();
    comment(&mut c, 2);
    notifications::read_all(&mut c, 1, &req(json!({"through_id":through}))).unwrap();
    assert_eq!(count(&mut c, 1), 1);
    assert_eq!(count(&mut c, 3), 0);
}

#[test]
fn health_reminders_require_consent_are_deduplicated_and_expire() {
    let mut c = database();
    c.execute("UPDATE surf_sessions SET session_date=date('now','-1 day') WHERE id=1", []).unwrap();
    assert_eq!(count(&mut c, 1), 0);
    c.execute("UPDATE users SET health_consent_at='2026-01-01' WHERE id=1", []).unwrap();
    assert_eq!(count(&mut c, 1), 1);
    assert_eq!(count(&mut c, 1), 1);
    let first = list(&mut c, 1)["items"][0].clone();
    assert_eq!(first["kind"], "health_reminder");
    assert_eq!(first["reminder_hours"], 24);
    assert_eq!(first["actor"], Value::Null);
    assert_eq!(count(&mut c, 2), 0);
    c.execute("UPDATE surf_sessions SET session_date=date('now','-2 days') WHERE id=1", []).unwrap();
    assert_eq!(count(&mut c, 1), 1);
    assert_eq!(list(&mut c, 1)["items"].as_array().unwrap().len(), 1, "le rappel à 48 h remplace celui de la veille");
    assert_eq!(list(&mut c, 1)["items"][0]["reminder_hours"], 48);
    c.execute("UPDATE users SET health_consent_at=NULL WHERE id=1", []).unwrap();
    assert!(list(&mut c, 1)["items"].as_array().unwrap().is_empty());
    c.execute("UPDATE users SET health_consent_at='2026-01-01' WHERE id=1", []).unwrap();
    assert_eq!(count(&mut c, 1), 1);
    c.execute("UPDATE surf_sessions SET health_status='ok' WHERE id=1", []).unwrap();
    assert_eq!(count(&mut c, 1), 0);
    c.execute("UPDATE surf_sessions SET health_status=NULL,session_date=date('now','-4 days') WHERE id=1", []).unwrap();
    assert_eq!(count(&mut c, 1), 0);
    c.execute("UPDATE surf_sessions SET session_date=date('now','+1 day') WHERE id=1", []).unwrap();
    assert_eq!(count(&mut c, 1), 0);
}


#[test]
fn new_follow_notifies_the_followee_once_and_is_removed_on_unfollow() {
    let mut c = database();
    social::follow(&mut c, 2, 1).unwrap();
    social::follow(&mut c, 2, 1).unwrap();
    assert_eq!(count(&mut c, 1), 1);
    assert_eq!(count(&mut c, 2), 0);
    let notification = list(&mut c, 1)["items"][0].clone();
    assert_eq!(notification["kind"], "follow");
    assert_eq!(notification["session_id"], Value::Null);
    assert_eq!(notification["actor"]["id"], 2);
    let id = notification["id"].as_i64().unwrap();
    assert_eq!(notifications::mark_read(&mut c, 3, id).err().unwrap().status, 404);
    notifications::mark_read(&mut c, 1, id).unwrap();
    assert_eq!(count(&mut c, 1), 0);
    social::follow(&mut c, 2, 1).unwrap();
    assert_eq!(count(&mut c, 1), 0, "une nouvelle requête ne remet pas la notification en non lue");
    social::unfollow(&mut c, 2, 1).unwrap();
    assert!(list(&mut c, 1)["items"].as_array().unwrap().is_empty());
    social::follow(&mut c, 2, 1).unwrap();
    assert_eq!(count(&mut c, 1), 1);
    c.execute("DELETE FROM users WHERE id=2", []).unwrap();
    assert_eq!(count(&mut c, 1), 0);
}

#[test]
fn follow_migration_preserves_existing_notifications_and_read_state() {
    let mut c = db::open(":memory:").unwrap();
    for migration in [include_str!("../../migrations/001_init.sql"), include_str!("../../migrations/002_maquettes.sql"),
        include_str!("../../migrations/003_spots_osm.sql"), include_str!("../../migrations/004_onboarding.sql"), include_str!("../../migrations/005_terminal.sql"), include_str!("../../migrations/005_notifications.sql")] {
        c.execute_batch(migration).unwrap();
    }
    c.pragma_update(None, "user_version", 6).unwrap();
    // Le code actuel lit cette colonne (migration 009) : retirée avant db::migrate.
    c.execute("ALTER TABLE users ADD COLUMN public_profile_at TEXT", []).unwrap();
    c.execute("INSERT INTO users(id,email,password_hash,display_name) VALUES(1,'one@example.test','test','One'),(2,'two@example.test','test','Two')", []).unwrap();
    let spot: i64 = c.query_row("SELECT min(id) FROM spots", [], |r| r.get(0)).unwrap();
    c.execute("INSERT INTO surf_sessions(id,user_id,spot_id,session_date,duration_min,visibility) VALUES (1,1,?1,date('now'),60,'public')", [spot]).unwrap();
    // Amorcer l'ancien schéma sans appeler les vues qui exigent des migrations récentes.
    c.execute("INSERT INTO shakas(session_id,user_id) VALUES(1,2)", []).unwrap();
    let id: i64 = c.query_row("SELECT id FROM notifications", [], |r|r.get(0)).unwrap();
    c.execute("UPDATE notifications SET read_at='2026-12-01T10:00:00Z' WHERE id=?1", [id]).unwrap();
    let read_at: String = c.query_row("SELECT read_at FROM notifications WHERE id=?1", [id], |r| r.get(0)).unwrap();
    c.execute("INSERT INTO comments(session_id,user_id,body) VALUES(1,2,'Un commentaire')", []).unwrap();
    let comment_id = c.last_insert_rowid();
    let previous_max: i64 = c.query_row("SELECT max(id) FROM notifications", [], |r| r.get(0)).unwrap();
<<<<<<< HEAD
    c.execute("DELETE FROM comments WHERE id=?1", [comment_id]).unwrap();
=======
    reactions::delete(&mut c, 2, comment_id).unwrap();
    c.execute("ALTER TABLE users DROP COLUMN public_profile_at", []).unwrap();
>>>>>>> main
    db::migrate(&mut c).unwrap();
    assert_eq!(list(&mut c, 1)["items"][0]["read_at"], read_at);
    social::follow(&mut c, 2, 1).unwrap();
    assert_eq!(count(&mut c, 1), 1);
    assert!(list(&mut c, 1)["items"][0]["id"].as_i64().unwrap() > previous_max);
}
