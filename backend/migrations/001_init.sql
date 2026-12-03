-- Les CHECK sont un filet de sécurité : la validation (avec messages) est faite en Rust.

CREATE TABLE users (
    id                INTEGER PRIMARY KEY,
    email             TEXT NOT NULL UNIQUE,
    password_hash     TEXT NOT NULL,
    display_name      TEXT NOT NULL CHECK (length(display_name) BETWEEN 1 AND 50),
    favorite_spot_id  INTEGER REFERENCES spots(id) ON DELETE SET NULL,
    -- Consentement explicite au traitement des données de santé (RGPD art. 9).
    health_consent_at TEXT,
    created_at        TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
) STRICT;

CREATE TABLE spots (
    id         INTEGER PRIMARY KEY,
    name       TEXT NOT NULL CHECK (length(name) BETWEEN 1 AND 100),
    country    TEXT NOT NULL CHECK (length(country) = 2),
    lat        REAL NOT NULL CHECK (lat BETWEEN -90 AND 90),
    lon        REAL NOT NULL CHECK (lon BETWEEN -180 AND 180),
    created_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
    created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
) STRICT;

CREATE TABLE auth_tokens (
    token_hash BLOB PRIMARY KEY,
    user_id    INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    expires_at TEXT NOT NULL
) STRICT, WITHOUT ROWID;
CREATE INDEX auth_tokens_user ON auth_tokens (user_id);

-- "Amis" = suivi mutuel.
CREATE TABLE follows (
    follower_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    followee_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    created_at  TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
    PRIMARY KEY (follower_id, followee_id),
    CHECK (follower_id <> followee_id)
) STRICT, WITHOUT ROWID;
CREATE INDEX follows_followee ON follows (followee_id);

CREATE TABLE surf_sessions (
    id                     INTEGER PRIMARY KEY,
    user_id                INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    spot_id                INTEGER NOT NULL REFERENCES spots(id),
    session_date           TEXT NOT NULL,
    duration_min           INTEGER NOT NULL CHECK (duration_min BETWEEN 1 AND 1440),
    water_dirty            INTEGER CHECK (water_dirty IN (0, 1)),
    crowd                  INTEGER CHECK (crowd BETWEEN 1 AND 5),
    wave_quality           INTEGER CHECK (wave_quality BETWEEN 1 AND 5),
    notes                  TEXT,
    visibility             TEXT NOT NULL DEFAULT 'friends'
                           CHECK (visibility IN ('public', 'friends', 'private')),
    -- Renseigné quand la qualité de l'eau est corrigée après coup (utile aux stats).
    water_dirty_revised_at TEXT,
    created_at             TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
    updated_at             TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
) STRICT;
CREATE INDEX surf_sessions_user ON surf_sessions (user_id, id);
CREATE INDEX surf_sessions_spot ON surf_sessions (spot_id, session_date);

CREATE TABLE session_tags (
    session_id INTEGER NOT NULL REFERENCES surf_sessions(id) ON DELETE CASCADE,
    user_id    INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    PRIMARY KEY (session_id, user_id)
) STRICT, WITHOUT ROWID;
CREATE INDEX session_tags_user ON session_tags (user_id);

CREATE TABLE health_reports (
    id         INTEGER PRIMARY KEY,
    session_id INTEGER NOT NULL REFERENCES surf_sessions(id) ON DELETE CASCADE,
    user_id    INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    symptoms   TEXT NOT NULL,  -- tableau JSON, valeurs validées en Rust
    onset_date TEXT NOT NULL,
    notes      TEXT,
    created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
) STRICT;
CREATE INDEX health_reports_session ON health_reports (session_id);

-- Amorçage : quelques spots français (coordonnées approximatives).
INSERT INTO spots (name, country, lat, lon) VALUES
    ('Hossegor - La Gravière',      'FR', 43.6745, -1.4425),
    ('Seignosse - Les Estagnots',   'FR', 43.6890, -1.4430),
    ('Capbreton - La Piste',        'FR', 43.6420, -1.4480),
    ('Anglet - Les Cavaliers',      'FR', 43.5230, -1.5280),
    ('Biarritz - Grande Plage',     'FR', 43.4840, -1.5600),
    ('Biarritz - Côte des Basques', 'FR', 43.4780, -1.5670),
    ('Guéthary - Parlementia',      'FR', 43.4260, -1.6130),
    ('Mimizan',                     'FR', 44.2130, -1.3000),
    ('Lacanau Océan',               'FR', 45.0010, -1.2030),
    ('Montalivet',                  'FR', 45.3780, -1.1580),
    ('Les Sables-d''Olonne',        'FR', 46.4940, -1.7900),
    ('La Torche',                   'FR', 47.8370, -4.3500),
    ('Siouville',                   'FR', 49.5600, -1.8400),
    ('Étretat',                     'FR', 49.7070,  0.2000);
