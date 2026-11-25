CREATE TABLE IF NOT EXISTS interest_counts (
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
  PRIMARY KEY (month_utc, category)
);
