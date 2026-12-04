-- Signalements privés, sans pièces jointes pour le moment.
CREATE TABLE incident_reports (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    session_id INTEGER NOT NULL REFERENCES surf_sessions(id) ON DELETE CASCADE,
    request_key TEXT NOT NULL,
    payload_hash BLOB NOT NULL,
    context TEXT NOT NULL CHECK(json_valid(context)),
    categories TEXT NOT NULL CHECK(json_valid(categories)),
    notes TEXT,
    contact_allowed INTEGER NOT NULL CHECK(contact_allowed IN (0,1)),
    shared_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
    health_consent_at TEXT,
    health_report_id INTEGER REFERENCES health_reports(id) ON DELETE SET NULL,
    created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
    UNIQUE(user_id, request_key)
) STRICT;
CREATE INDEX incident_reports_session ON incident_reports(session_id);
