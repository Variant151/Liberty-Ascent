CREATE TABLE IF NOT EXISTS use_case_counts (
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
  PRIMARY KEY (month_utc, event_type, path, topic, issue)
);
