CREATE TABLE IF NOT EXISTS document_upload_counts (
  month_utc TEXT NOT NULL CHECK (
    length(month_utc) = 7
    AND substr(month_utc, 5, 1) = '-'
    AND substr(month_utc, 1, 4) GLOB '[0-9][0-9][0-9][0-9]'
    AND substr(month_utc, 6, 2) GLOB '[0-9][0-9]'
  ),
  method TEXT NOT NULL CHECK (method IN ('upload', 'camera')),
  file_type TEXT NOT NULL CHECK (file_type IN ('pdf', 'image', 'unsupported')),
  outcome TEXT NOT NULL CHECK (outcome IN ('accepted', 'rejected')),
  selections INTEGER NOT NULL DEFAULT 1 CHECK (selections > 0),
  PRIMARY KEY (month_utc, method, file_type, outcome)
);
