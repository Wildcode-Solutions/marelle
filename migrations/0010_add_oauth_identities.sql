CREATE TABLE oauth_identities (
  provider TEXT NOT NULL CHECK (provider IN ('google', 'apple')),
  subject TEXT NOT NULL,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at INTEGER NOT NULL DEFAULT (unixepoch()),
  PRIMARY KEY (provider, subject),
  UNIQUE (provider, user_id)
) STRICT;

CREATE INDEX idx_oauth_identities_user ON oauth_identities (user_id);
