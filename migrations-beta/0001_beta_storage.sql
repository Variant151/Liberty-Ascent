CREATE TABLE IF NOT EXISTS beta_interest_counts (
  month_utc TEXT NOT NULL CHECK (
    length(month_utc) = 7
    AND substr(month_utc, 5, 1) = '-'
    AND substr(month_utc, 1, 4) GLOB '[0-9][0-9][0-9][0-9]'
    AND substr(month_utc, 6, 2) GLOB '[0-9][0-9]'
  ),
  category TEXT NOT NULL CHECK (
    category IN (
      'understand_notice',
      'find_benefits',
      'prepare_response',
      'find_help',
      'explore'
    )
  ),
  selections INTEGER NOT NULL DEFAULT 0 CHECK (selections >= 0),
  source TEXT NOT NULL DEFAULT 'beta' CHECK (source = 'beta'),
  PRIMARY KEY (month_utc, category)
);

CREATE TABLE IF NOT EXISTS beta_use_case_counts (
  month_utc TEXT NOT NULL CHECK (
    length(month_utc) = 7
    AND substr(month_utc, 5, 1) = '-'
    AND substr(month_utc, 1, 4) GLOB '[0-9][0-9][0-9][0-9]'
    AND substr(month_utc, 6, 2) GLOB '[0-9][0-9]'
  ),
  event_type TEXT NOT NULL CHECK (
    event_type IN (
      'path_selected',
      'benefit_match',
      'resource_opened',
      'notice_helper_opened',
      'housing_packet_downloaded',
      'housing_packet_printed'
    )
  ),
  path TEXT NOT NULL CHECK (path IN ('benefits', 'housing', 'unsure', 'resources')),
  topic TEXT NOT NULL CHECK (
    topic IN (
      'none',
      'snap',
      'husky',
      'energy',
      'cash',
      'unemployment',
      'other',
      'basic_needs',
      'health',
      'housing_utilities',
      'income_work',
      'family_safety',
      'specialized',
      'legal_help'
    )
  ),
  issue TEXT NOT NULL CHECK (
    issue IN (
      'none',
      'apply',
      'renewal',
      'documents',
      'change',
      'denial_overpayment',
      'unsure',
      'eviction_notice',
      'court_papers',
      'lockout',
      'repairs',
      'rent_dispute',
      'subsidy',
      'shelter',
      'other'
    )
  ),
  selections INTEGER NOT NULL DEFAULT 1 CHECK (selections > 0),
  source TEXT NOT NULL DEFAULT 'beta' CHECK (source = 'beta'),
  PRIMARY KEY (month_utc, event_type, path, topic, issue)
);

CREATE TABLE IF NOT EXISTS beta_encrypted_case_records (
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

CREATE INDEX IF NOT EXISTS beta_encrypted_case_records_expiry
  ON beta_encrypted_case_records (expires_at);
