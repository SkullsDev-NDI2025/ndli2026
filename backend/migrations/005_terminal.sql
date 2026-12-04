-- Shakas envoyés depuis la version terminal (curl), sans compte : comptés avec les autres.
-- Rien n'identifie l'expéditeur ; la limite d'envoi est tenue en mémoire par le serveur.
CREATE TABLE terminal_shakas (
    id         INTEGER PRIMARY KEY,
    session_id INTEGER NOT NULL REFERENCES surf_sessions(id) ON DELETE CASCADE,
    created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
) STRICT;
CREATE INDEX terminal_shakas_session ON terminal_shakas (session_id);
