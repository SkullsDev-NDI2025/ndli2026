-- Alignement sur les maquettes (canvas "App surf : design").
-- Exécutée avec foreign_keys = OFF (voir db::migrate) pour pouvoir reconstruire surf_sessions.

-- ---------------------------------------------------------------------------
-- Sessions : titre, heure de début, affluence en 3 niveaux, conditions relevées
-- pendant la session, réponse au suivi santé ("tout va bien" / "signaler").
-- SQLite ne sait pas modifier un CHECK : on reconstruit la table.
-- ---------------------------------------------------------------------------
CREATE TABLE surf_sessions_new (
    id                     INTEGER PRIMARY KEY,
    user_id                INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    spot_id                INTEGER NOT NULL REFERENCES spots(id),
    session_date           TEXT NOT NULL,
    start_time             TEXT CHECK (start_time IS NULL OR (length(start_time) = 5 AND start_time BETWEEN '00:00' AND '23:59')),
    duration_min           INTEGER NOT NULL CHECK (duration_min BETWEEN 1 AND 1440),
    title                  TEXT,
    notes                  TEXT,
    -- Rapport de spot
    crowd                  TEXT CHECK (crowd IN ('calm', 'ok', 'crowded')),
    wave_quality           INTEGER CHECK (wave_quality BETWEEN 1 AND 5),
    -- Conditions relevées par l'app (Open-Meteo) au moment du log
    swell_height_m         REAL,
    swell_period_s         REAL,
    swell_direction_deg    REAL,
    wind_speed_kmh         REAL,
    wind_direction_deg     REAL,
    water_temp_c           REAL,
    air_temp_c             REAL,
    -- Qualité de l'eau et santé : visibles du seul propriétaire
    water_dirty            INTEGER CHECK (water_dirty IN (0, 1)),
    water_dirty_revised_at TEXT,
    health_status          TEXT CHECK (health_status IN ('ok', 'issue')),
    health_checked_at      TEXT,
    visibility             TEXT NOT NULL DEFAULT 'friends'
                           CHECK (visibility IN ('public', 'friends', 'private')),
    created_at             TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
    updated_at             TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
) STRICT;

INSERT INTO surf_sessions_new
    (id, user_id, spot_id, session_date, duration_min, notes, crowd, wave_quality,
     water_dirty, water_dirty_revised_at, health_status, health_checked_at,
     visibility, created_at, updated_at)
SELECT s.id, s.user_id, s.spot_id, s.session_date, s.duration_min, s.notes,
       CASE WHEN s.crowd IS NULL THEN NULL
            WHEN s.crowd <= 2 THEN 'calm'
            WHEN s.crowd = 3 THEN 'ok'
            ELSE 'crowded' END,
       s.wave_quality, s.water_dirty, s.water_dirty_revised_at,
       CASE WHEN EXISTS (SELECT 1 FROM health_reports h WHERE h.session_id = s.id) THEN 'issue' END,
       (SELECT min(h.created_at) FROM health_reports h WHERE h.session_id = s.id),
       s.visibility, s.created_at, s.updated_at
FROM surf_sessions s;

DROP TABLE surf_sessions;
ALTER TABLE surf_sessions_new RENAME TO surf_sessions;
CREATE INDEX surf_sessions_user ON surf_sessions (user_id, id);
CREATE INDEX surf_sessions_spot ON surf_sessions (spot_id, session_date);

-- ---------------------------------------------------------------------------
-- Shakas et commentaires
-- ---------------------------------------------------------------------------
CREATE TABLE shakas (
    session_id INTEGER NOT NULL REFERENCES surf_sessions(id) ON DELETE CASCADE,
    user_id    INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
    PRIMARY KEY (session_id, user_id)
) STRICT, WITHOUT ROWID;

CREATE TABLE comments (
    id         INTEGER PRIMARY KEY,
    session_id INTEGER NOT NULL REFERENCES surf_sessions(id) ON DELETE CASCADE,
    user_id    INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    body       TEXT NOT NULL CHECK (length(body) BETWEEN 1 AND 1000),
    created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
) STRICT;
CREATE INDEX comments_session ON comments (session_id, id);

-- ---------------------------------------------------------------------------
-- Spots : nom court + région ("La Nord" / "Hossegor, Landes")
-- ---------------------------------------------------------------------------
ALTER TABLE spots ADD COLUMN region TEXT;

UPDATE spots SET name = 'La Gravière',         region = 'Hossegor, Landes'                 WHERE name = 'Hossegor - La Gravière';
UPDATE spots SET name = 'Les Estagnots',       region = 'Seignosse, Landes'                WHERE name = 'Seignosse - Les Estagnots';
UPDATE spots SET name = 'La Piste',            region = 'Capbreton, Landes'                WHERE name = 'Capbreton - La Piste';
UPDATE spots SET name = 'Les Cavaliers',       region = 'Anglet, Pyrénées-Atlantiques'     WHERE name = 'Anglet - Les Cavaliers';
UPDATE spots SET name = 'Grande Plage',        region = 'Biarritz, Pyrénées-Atlantiques'   WHERE name = 'Biarritz - Grande Plage';
UPDATE spots SET name = 'Côte des Basques',    region = 'Biarritz, Pyrénées-Atlantiques'   WHERE name = 'Biarritz - Côte des Basques';
UPDATE spots SET name = 'Parlementia',         region = 'Guéthary, Pyrénées-Atlantiques'   WHERE name = 'Guéthary - Parlementia';
UPDATE spots SET region = 'Landes'             WHERE name = 'Mimizan';
UPDATE spots SET region = 'Lacanau, Gironde'   WHERE name = 'Lacanau Océan';
UPDATE spots SET region = 'Vendays-Montalivet, Gironde' WHERE name = 'Montalivet';
UPDATE spots SET region = 'Vendée'             WHERE name = 'Les Sables-d''Olonne';
UPDATE spots SET region = 'Plomeur, Finistère' WHERE name = 'La Torche';
UPDATE spots SET region = 'Manche'             WHERE name = 'Siouville';
UPDATE spots SET region = 'Seine-Maritime'     WHERE name = 'Étretat';

-- Spots des maquettes (coordonnées approximatives).
INSERT INTO spots (name, region, country, lat, lon) VALUES
    ('La Nord',        'Hossegor, Landes',  'FR', 43.6720, -1.4440),
    ('Les Culs Nuls',  'Hossegor, Landes',  'FR', 43.6800, -1.4430),
    ('La Centrale',    'Hossegor, Landes',  'FR', 43.6610, -1.4450),
    ('Le Sud',         'Hossegor, Landes',  'FR', 43.6590, -1.4460),
    ('Santocha',       'Capbreton, Landes', 'FR', 43.6530, -1.4470),
    ('Les Bourdaines', 'Seignosse, Landes', 'FR', 43.7010, -1.4410);
