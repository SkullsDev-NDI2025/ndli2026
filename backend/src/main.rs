mod api;
mod db;
mod http;
mod storage;

use std::{env, sync::Arc, thread};

fn main() {
    let db_path = env::var("DATABASE_PATH").unwrap_or_else(|_| "surf.db".into());
    let port: u16 = env::var("PORT").ok().and_then(|p| p.parse().ok()).unwrap_or(8080);
    let workers: usize = env::var("WORKERS").ok().and_then(|w| w.parse().ok()).unwrap_or(4);

    match db::open(&db_path).map_err(Into::into).and_then(|mut c| db::migrate(&mut c)) {
        Ok(()) => eprintln!("database ready: {db_path}"),
        Err(e) => {
            eprintln!("database init failed ({db_path}): {e}");
            std::process::exit(1);
        }
    }

    // PID 1 dans un conteneur scratch : sans handler, SIGTERM est ignoré.
    ctrlc::set_handler(|| std::process::exit(0)).expect("signal handler");

    let cleanup_db = db_path.clone();
    thread::spawn(move || {
        if let Ok(c) = db::open(&cleanup_db) {
            loop {
                api::photos::cleanup(&c);
                thread::sleep(std::time::Duration::from_secs(60));
            }
        }
    });

    let server = Arc::new(tiny_http::Server::http(("0.0.0.0", port)).expect("bind"));
    eprintln!("listening on :{port} ({workers} workers)");

    // Un thread = une connexion SQLite (WAL : lectures concurrentes, écritures sérialisées).
    let handles: Vec<_> = (0..workers)
        .map(|_| {
            let server = server.clone();
            let db_path = db_path.clone();
            thread::spawn(move || {
                let mut conn = db::open(&db_path).expect("open database");
                for rq in server.incoming_requests() {
                    http::serve(&mut conn, rq);
                }
            })
        })
        .collect();
    for h in handles {
        let _ = h.join();
    }
}
