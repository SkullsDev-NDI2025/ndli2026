use rusqlite::Connection;
use serde_json::{json, Value};
use super::*;

fn database() -> Connection {
    let mut c=db::open(":memory:").unwrap(); db::migrate(&mut c).unwrap();
    c.execute("INSERT INTO users(id,email,password_hash,display_name) VALUES(1,'one@example.test','test','One'),(2,'two@example.test','test','Two')",[]).unwrap();
    c.execute("INSERT INTO spots(id,name,country,lat,lon) VALUES(10000,'La Torche','FR',47.83,-4.35)",[]).unwrap(); c
}
fn token(c:&mut Connection, uid:i64, write:bool) -> (String,Context) {
    let result=issue_token(c,uid,&internal(json!({"name":"Client test","allow_write":write}))).unwrap().body.unwrap();
    let secret=result["token"].as_str().unwrap().to_owned();
    let mut req=internal(json!({}));req.token=Some(secret.clone());
    (secret,authenticate(c,&req).unwrap())
}
fn draft() -> Value {json!({"spot_id":10000,"duration_min":90,"title":"Session du matin"})}
fn prepare_id(c:&mut Connection, context:Context) -> String {
    tools::call(c,context,"preparer_session",draft()).unwrap()["action_id"].as_str().unwrap().into()
}
fn rows(c:&Connection) -> i64 {c.query_row("SELECT count(*) FROM surf_sessions",[],|r|r.get(0)).unwrap()}

#[test]
fn five_tools_use_real_data_and_hide_health_and_other_accounts() {
    let mut c=database();let (_,ctx)=token(&mut c,1,true);
    assert_eq!(tools::list(true)["tools"].as_array().unwrap().len(),5);
    assert_eq!(tools::list(false)["tools"].as_array().unwrap().len(),3);
    c.execute("INSERT INTO surf_sessions(user_id,spot_id,session_date,duration_min,title,visibility,health_status,water_dirty) VALUES(1,10000,date('now'),60,'Mon carnet','private','issue',1),(2,10000,date('now'),120,'Autre carnet','public',NULL,NULL)",[]).unwrap();
    let result=tools::call(&mut c,ctx,"consulter_mes_sessions",json!({})).unwrap();
    assert_eq!(result["sessions"].as_array().unwrap().len(),1);
    assert_eq!(result["sessions"][0]["title"],"Mon carnet");
    for key in ["health_status","health_reports","water_dirty","health_checked_at"] {assert!(result["sessions"][0].get(key).is_none());}
    let search=tools::call(&mut c,ctx,"chercher_spots",json!({"q":"Torche"})).unwrap();
    assert!(search["spots"].as_array().unwrap().iter().any(|spot| spot["id"]==10000));
    let stats=tools::call(&mut c,ctx,"consulter_mes_statistiques",json!({})).unwrap();assert_eq!(stats["stats"]["sessions"],1);
}

#[test]
fn a_real_laut_approval_is_required_and_retries_create_one_private_session() {
    let mut c=database();let (secret,ctx)=token(&mut c,1,true);let id=prepare_id(&mut c,ctx);
    assert_eq!(rows(&c),0);
    assert_eq!(execute(&mut c,ctx,&id).err().unwrap().status,409);
    assert_eq!(approve(&mut c,2,&id).err().unwrap().status,404);
    // Le secret MCP ne permet jamais d'utiliser le endpoint d'approbation de l'app.
    let mut request=internal(json!({}));request.token=Some(secret);request.path=vec!["me".into(),"mcp-actions".into(),id.clone(),"approve".into()];
    assert_eq!(crate::api::dispatch(&mut c,&request).err().unwrap().status,401);
    approve(&mut c,1,&id).unwrap();
    let result=execute(&mut c,ctx,&id).unwrap();assert_eq!(result["session"]["visibility"],"private");
    let replay=execute(&mut c,ctx,&id).unwrap();assert_eq!(result,replay);assert_eq!(rows(&c),1);
    let sid=result["session"]["id"].as_i64().unwrap();
    c.execute("DELETE FROM surf_sessions WHERE id=?1",[sid]).unwrap();
    assert_eq!(execute(&mut c,ctx,&id).err().unwrap().status,410);assert_eq!(rows(&c),0);
}

#[test]
fn scopes_identity_expiry_and_revocation_are_enforced() {
    let mut c=database();let (read_secret,read_ctx)=token(&mut c,1,false);
    assert_eq!(tools::call(&mut c,read_ctx,"preparer_session",draft()).err().unwrap().status,403);
    let (_,owner)=token(&mut c,1,true);let (_,other_token)=token(&mut c,1,true);let (_,other_user)=token(&mut c,2,true);
    let id=prepare_id(&mut c,owner);approve(&mut c,1,&id).unwrap();
    assert_eq!(execute(&mut c,other_token,&id).err().unwrap().status,404);
    assert_eq!(execute(&mut c,other_user,&id).err().unwrap().status,404);
    c.execute("UPDATE mcp_actions SET expires_at='2000-01-01' WHERE id=?1",[&id]).unwrap();
    assert_eq!(execute(&mut c,owner,&id).err().unwrap().status,410);
    assert_eq!(approve(&mut c,1,&id).err().unwrap().status,404);
    assert_eq!(revoke_token(&mut c,2,owner.token_id).err().unwrap().status,404);
    let pending=prepare_id(&mut c,owner);approve(&mut c,1,&pending).unwrap();
    revoke_token(&mut c,1,owner.token_id).unwrap();assert!(action(&c,1,&pending).is_err());
    assert_eq!(rows(&c),0);
    c.execute("UPDATE mcp_tokens SET expires_at='2000-01-01' WHERE id=?1",[read_ctx.token_id]).unwrap();
    let mut req=internal(json!({}));req.token=Some(read_secret);assert_eq!(authenticate(&c,&req).err().unwrap().status,401);
}

#[test]
fn invalid_inputs_cannot_be_used_to_bypass_confirmation_or_set_health_data() {
    let mut c=database();let (_,ctx)=token(&mut c,1,true);
    for value in [json!({"spot_id":10000,"duration_min":-1}),json!({"spot_id":10000,"duration_min":90,"user_id":2}),
        json!({"spot_id":10000,"duration_min":90,"health_status":"ok"}),json!({"spot_id":10000,"duration_min":90,"visibility":"invalid"}),
        json!({"spot_id":10000,"duration_min":90,"session_date":"9999-12-31"})] {
        assert!(tools::call(&mut c,ctx,"preparer_session",value).is_err());
    }
    let id=prepare_id(&mut c,ctx);
    assert!(tools::call(&mut c,ctx,"ajouter_session",json!({"action_id":id,"confirmed":true})).is_err());
    assert_eq!(rows(&c),0);
    assert!(tools::call(&mut c,ctx,"consulter_mes_sessions",json!({"user_id":2})).is_err());
    assert!(tools::call(&mut c,ctx,"chercher_spots",json!({"lat":91,"lon":0})).is_err());
    assert!(tools::call(&mut c,ctx,"chercher_spots",json!({"limit":200})).is_err());
    let mut req=internal(json!({}));req.token=Some("regular-app-token".into());
    c.execute("INSERT INTO auth_tokens(token_hash,user_id,expires_at) VALUES(?1,1,'2099-01-01')",[hash("regular-app-token")]).unwrap();
    assert_eq!(authenticate(&c,&req).err().unwrap().status,401);
}

#[test]
fn secrets_are_not_listed_and_cookie_csrf_still_protects_the_approval_route() {
    let mut c=database();let (secret,ctx)=token(&mut c,1,true);
    assert!(!list_tokens(&c,1).unwrap().body.unwrap().to_string().contains(&secret));
    assert_eq!(list_tokens(&c,2).unwrap().body.unwrap(),json!([]));
    let id=prepare_id(&mut c,ctx);
    c.execute("INSERT INTO auth_tokens(token_hash,user_id,expires_at) VALUES(?1,1,'2099-01-01')",[hash("app-session")]).unwrap();
    let mut req=internal(json!({}));req.token=Some("app-session".into());req.token_from_cookie=true;
    req.path=vec!["me".into(),"mcp-actions".into(),id.clone(),"approve".into()];
    assert_eq!(crate::api::dispatch(&mut c,&req).err().unwrap().status,403);
    req.csrf_header=true;crate::api::dispatch(&mut c,&req).unwrap();
    execute(&mut c,ctx,&id).unwrap();assert_eq!(rows(&c),1);
}
