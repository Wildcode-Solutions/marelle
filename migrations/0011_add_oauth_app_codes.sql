-- Code à usage unique par lequel l’application mobile récupère sa session après une connexion
-- Google ou Apple : la fenêtre de connexion ne partage pas ses cookies avec l’application.
CREATE TABLE oauth_app_codes (
  code_hash TEXT PRIMARY KEY,
  challenge TEXT NOT NULL,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  is_registration INTEGER NOT NULL CHECK (is_registration IN (0, 1)),
  expires_at INTEGER NOT NULL
) STRICT;
