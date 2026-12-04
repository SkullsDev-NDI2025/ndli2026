-- Compte public : ses sessions (hors `private`) sont visibles de tous, même sans compte
-- (version terminal). Désactivé par défaut.
ALTER TABLE users ADD COLUMN public_profile_at TEXT;
