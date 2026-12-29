CREATE TABLE account_deletion_intents (
  token_hash TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  expires_at INTEGER NOT NULL
);

CREATE INDEX idx_account_deletion_intents_user ON account_deletion_intents(user_id);
