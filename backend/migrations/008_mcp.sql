-- Accès MCP séparés des sessions de connexion : jamais utilisables pour valider une action.
CREATE TABLE mcp_tokens (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    name TEXT NOT NULL CHECK (length(name) BETWEEN 1 AND 50),
    token_hash BLOB NOT NULL UNIQUE,
    allow_write INTEGER NOT NULL DEFAULT 0 CHECK (allow_write IN (0, 1)),
    created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
    expires_at TEXT NOT NULL
) STRICT;
CREATE INDEX mcp_tokens_user ON mcp_tokens(user_id);

CREATE TABLE mcp_actions (
    id TEXT PRIMARY KEY,
    token_id INTEGER NOT NULL REFERENCES mcp_tokens(id) ON DELETE CASCADE,
    payload TEXT NOT NULL CHECK (json_valid(payload)),
    created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
    expires_at TEXT NOT NULL,
    approved_at TEXT,
    executed_at TEXT,
    session_id INTEGER REFERENCES surf_sessions(id) ON DELETE SET NULL
) STRICT;
CREATE INDEX mcp_actions_token ON mcp_actions(token_id);
