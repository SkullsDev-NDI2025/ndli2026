use std::collections::HashMap;
use rusqlite::Connection;
use serde_json::{json, Value};
use crate::{db, http::{Req, Res}};
use super::{dispatch, incidents, sessions, views};
fn req(method: &str, path: &str, body: Value) -> Req {
    Req { method:method.into(),path:path.split('/').filter(|s|!s.is_empty()).map(str::to_owned).collect(),query:HashMap::new(),token:None,token_from_cookie:false,cookie_mode:false,csrf_header:false,body:body.to_string().into_bytes() }
}
fn body(result: Res) -> Value { result.unwrap().body.unwrap() }
fn setup() -> (Connection,i64) {
    let mut c = db::open(":memory:").unwrap(); db::migrate(&mut c).unwrap();
    c.execute_batch("INSERT INTO users(id,email,password_hash,display_name) VALUES(1,'owner@example.test','test','Owner'),(2,'friend@example.test','test','Friend');").unwrap();
    let s = body(sessions::create(&mut c,1,&req("POST","/sessions",json!({"spot_id":12,"duration_min":90,"visibility":"public"}))));
    (c,s["id"].as_i64().unwrap())
}
fn draft() -> Value { json!({"request_key":"incident-one","categories":["water","odor"],"notes":"Près de la sortie","share_identity":true,"contact_allowed":false}) }
#[test]
fn incident_is_owned_private_persistent_and_idempotent() {
    let (mut c,sid) = setup();
    let first = body(incidents::create(&mut c,1,sid,&req("POST","/",draft())));
    let again = body(incidents::create(&mut c,1,sid,&req("POST","/",draft())));
    assert_eq!(first,again); assert_eq!(first["contact_allowed"],false);
    assert_eq!(c.query_row("SELECT count(*) FROM incident_reports",[],|r|r.get::<_,i64>(0)).unwrap(),1);
    let id = first["id"].as_i64().unwrap();
    assert_eq!(incidents::get(&c,2,id).err().unwrap().status,404);
    assert_eq!(incidents::create(&mut c,2,sid,&req("POST","/",draft())).err().unwrap().status,403);
    let mut changed=draft(); changed["notes"]=json!("Changement");
    assert_eq!(incidents::create(&mut c,1,sid,&req("POST","/",changed)).err().unwrap().status,409);
    let friend=views::session(&c,sid,2).unwrap().unwrap();
    assert!(friend.get("incidents").is_none()); assert!(friend.get("water_dirty").is_none()); assert!(friend.get("health_reports").is_none());
    c.execute("DELETE FROM surf_sessions WHERE id=?1",[sid]).unwrap();
    assert_eq!(incidents::get(&c,1,id).err().unwrap().status,404);
}
#[test]
fn symptoms_require_specific_consent_and_retry_cannot_duplicate_health_reports() {
    let (mut c,sid)=setup(); let mut b=draft();
    b["categories"]=json!([]); b["symptoms"]=json!(["ear","ear"]);
    assert!(incidents::create(&mut c,1,sid,&req("POST","/",b.clone())).is_err());
    assert_eq!(c.query_row("SELECT count(*) FROM incident_reports",[],|r|r.get::<_,i64>(0)).unwrap(),0);
    b["health_consent"]=json!(true);
    let report=body(incidents::create(&mut c,1,sid,&req("POST","/",b.clone())));
    assert_eq!(report["has_health_report"],true);
    assert_eq!(body(incidents::create(&mut c,1,sid,&req("POST","/",b)))["id"],report["id"]);
    assert_eq!(c.query_row("SELECT count(*) FROM health_reports",[],|r|r.get::<_,i64>(0)).unwrap(),1);
    let s=views::session(&c,sid,1).unwrap().unwrap(); assert_eq!(s["health_status"],"issue"); assert_eq!(s["water_dirty"],Value::Null);
    assert!(!views::me(&c,1).unwrap()["health_consent"].as_bool().unwrap());
}
#[test]
fn invalid_categories_and_sharing_are_rejected_and_normal_accounts_cannot_export() {
    let (mut c,sid)=setup();
    for (field,value) in [("categories",json!(["unknown"])),("categories",json!([])),("share_identity",json!(false)),("photos",json!(["file:///secret"])),("symptoms",json!(["unknown"]))] {
        let mut b=draft(); b[field]=value;
        assert!(incidents::create(&mut c,1,sid,&req("POST","/",b)).is_err(),"{field}");
    }
    let mut r=req("GET","/association/incidents",json!({})); r.token=Some("normal-app-token".into());
    assert!(matches!(dispatch(&mut c,&r).err().unwrap().status,401|503));
}
#[test]
fn association_export_respects_contact_and_specific_health_consent_and_freezes_context() {
    std::env::set_var("LAUT_ASSOCIATION_TOKEN","test-association-access-0123456789-abcdef");
    let (mut c,sid)=setup(); let mut b=draft(); b["symptoms"]=json!(["ear"]); b["health_consent"]=json!(true);
    let report=body(incidents::create(&mut c,1,sid,&req("POST","/",b)));
    let mut r=req("GET","/association/incidents",json!({})); r.token=Some("test-association-access-0123456789-abcdef".into());
    // Une modification du compte/carnet ne réécrit pas le signalement déjà consenti.
    c.execute_batch("UPDATE users SET display_name='Changed',email='changed@example.test' WHERE id=1; UPDATE surf_sessions SET start_time='23:45';").unwrap();
    let export=body(incidents::association(&c,&r)); let item=&export["items"][0];
    assert_eq!(item["reporter_name"],"Owner"); assert_eq!(item["start_time"],Value::Null); assert!(item.get("contact_email").is_none());
    assert_eq!(item["symptoms"],json!(["ear"])); assert_eq!(item["id"],report["id"]);
    let mut b=draft(); b["request_key"]=json!("contact-enabled"); b["contact_allowed"]=json!(true);
    body(incidents::create(&mut c,1,sid,&req("POST","/",b)));
    let export=body(incidents::association(&c,&r)); let item=&export["items"][1];
    assert_eq!(item["contact_email"],"changed@example.test"); assert_eq!(item["symptoms"],json!([]));
    r.token_from_cookie=true; assert_eq!(incidents::association(&c,&r).err().unwrap().status,401);
}
