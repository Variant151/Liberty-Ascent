CREATE TABLE IF NOT EXISTS encrypted_case_records (
  record_id TEXT PRIMARY KEY NOT NULL CHECK (
    length(record_id) = 32
    AND record_id NOT GLOB '*[^0-9a-f]*'
  ),
  token_hash TEXT NOT NULL CHECK (
    length(token_hash) = 64
    AND token_hash NOT GLOB '*[^0-9a-f]*'
  ),
  iv TEXT NOT NULL CHECK (length(iv) = 16),
  ciphertext TEXT NOT NULL CHECK (length(ciphertext) BETWEEN 1 AND 131072),
  created_at INTEGER NOT NULL,
  expires_at INTEGER NOT NULL CHECK (expires_at > created_at)
);

CREATE INDEX IF NOT EXISTS encrypted_case_records_expiry
  ON encrypted_case_records (expires_at);
