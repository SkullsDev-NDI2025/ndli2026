-- Le partage avec l’association est distinct du consentement santé.
ALTER TABLE users ADD COLUMN sessions_shared_at TEXT;
ALTER TABLE users ADD COLUMN onboarding_completed_at TEXT;

-- Les comptes existants continuent d’accéder à l’app sans refaire l’inscription.
-- Aucun consentement de partage n’est accordé implicitement.
UPDATE users SET onboarding_completed_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now');
