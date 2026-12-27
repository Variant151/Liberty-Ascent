-- Totals that stay after single summaries are deleted at 36 months.
-- functions/_shared/permanent-totals.js fills them, once for each finished month and year.
-- A group with fewer than 5 results could describe one household, so it can't be stored.

CREATE TABLE IF NOT EXISTS permanent_totals (
  period TEXT NOT NULL,           -- '2027' or '2027-03'
  breakdown TEXT NOT NULL,        -- what the results are grouped by, such as 'region' or 'region+income'
  group_name TEXT NOT NULL,       -- such as 'eastern' or 'eastern+under_20k'
  results INTEGER NOT NULL CHECK (results >= 5),
  cliffs INTEGER NOT NULL,
  avg_income INTEGER NOT NULL,    -- averages are rounded, so totals can't be subtracted to reveal one household
  avg_benefits INTEGER NOT NULL,
  avg_net_change INTEGER NOT NULL,
  PRIMARY KEY (period, breakdown, group_name)
);

CREATE TABLE IF NOT EXISTS permanent_program_totals (
  period TEXT NOT NULL,
  breakdown TEXT NOT NULL,
  group_name TEXT NOT NULL,
  program_key TEXT NOT NULL,
  results INTEGER NOT NULL CHECK (results >= 5),
  likely INTEGER NOT NULL,
  near_cliff INTEGER NOT NULL,
  phase_out INTEGER NOT NULL,
  avg_value INTEGER,              -- empty when fewer than 5 results had a value
  PRIMARY KEY (period, breakdown, group_name, program_key)
);

-- One row for each month and year that has been counted, even when every group was too small to keep.
CREATE TABLE IF NOT EXISTS permanent_periods (
  period TEXT PRIMARY KEY,
  counted_on TEXT NOT NULL
);
