CREATE TABLE session_photos (
    id INTEGER PRIMARY KEY,
    session_id INTEGER NOT NULL REFERENCES surf_sessions(id) ON DELETE CASCADE,
    request_key TEXT NOT NULL,
    content_hash TEXT NOT NULL,
    object_key TEXT NOT NULL UNIQUE,
    width INTEGER NOT NULL,
    height INTEGER NOT NULL,
    byte_size INTEGER NOT NULL,
    UNIQUE(session_id, request_key)
);

-- La suppression d’une photo, session ou compte planifie le nettoyage S3.
-- Le worker réessaie si le stockage est momentanément indisponible.
CREATE TABLE media_delete_queue (
    object_key TEXT PRIMARY KEY,
    not_before INTEGER NOT NULL DEFAULT (unixepoch())
);
CREATE TRIGGER session_photo_cleanup AFTER DELETE ON session_photos BEGIN
    INSERT OR IGNORE INTO media_delete_queue(object_key) VALUES (OLD.object_key);
END;
