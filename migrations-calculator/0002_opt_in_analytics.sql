-- Moves opt-in analytics to new tables and deletes the old ones. Only anonymous daily totals are carried over.
--
-- The old tables held household details collected without consent. Copies of the site deployed
-- before sign-in was required can only read and write those table names, so removing them closes
-- the open reports on every old deployment at once.
--
-- Safe to run more than once: summaries shared with consent are kept.

DROP VIEW IF EXISTS v_region_cliff_summary;
DROP VIEW IF EXISTS v_program_demand_summary;
DROP VIEW IF EXISTS v_source_comparison;
DROP VIEW IF EXISTS v_assessment_mode_funnel;
DROP VIEW IF EXISTS v_income_bracket_distribution;
DROP VIEW IF EXISTS v_daily_activity_summary;
DROP TABLE IF EXISTS program_eligibility_events;
DROP TABLE IF EXISTS calculator_submissions;
DROP TABLE IF EXISTS analytics_events;

CREATE TABLE IF NOT EXISTS shared_summaries (
  id TEXT PRIMARY KEY,
  day_utc TEXT NOT NULL,
  source TEXT NOT NULL CHECK (source IN ('calculator', 'questionnaire')),
  assessment_mode TEXT NOT NULL CHECK (assessment_mode IN ('calculator', 'quick', 'full', 'detailed', 'deep')),
  policy_year TEXT NOT NULL,
  ct_region TEXT NOT NULL CHECK (ct_region IN ('eastern', 'north_central', 'northwest', 'south_central', 'southwest')),
  household_size INTEGER NOT NULL,
  current_income INTEGER NOT NULL CHECK (current_income % 1000 = 0),
  proposed_income INTEGER NOT NULL CHECK (proposed_income % 1000 = 0),
  fpl_pct INTEGER NOT NULL,
  smi_pct INTEGER NOT NULL,
  total_benefits_annual INTEGER NOT NULL,
  current_net_resources INTEGER NOT NULL,
  proposed_net_resources INTEGER NOT NULL,
  delta_net_annual INTEGER NOT NULL,
  emtr_pct INTEGER NOT NULL,
  is_benefits_cliff INTEGER NOT NULL CHECK (is_benefits_cliff IN (0, 1))
);

CREATE TABLE IF NOT EXISTS shared_program_results (
  submission_id TEXT NOT NULL REFERENCES shared_summaries(id) ON DELETE CASCADE,
  program_key TEXT NOT NULL,
  status TEXT NOT NULL,
  annual_value INTEGER NOT NULL,
  PRIMARY KEY (submission_id, program_key)
);

CREATE TABLE IF NOT EXISTS shared_events (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  day_utc TEXT NOT NULL,
  source TEXT NOT NULL CHECK (source IN ('calculator', 'questionnaire', 'site')),
  event_type TEXT NOT NULL,
  assessment_mode TEXT NOT NULL,
  ct_region TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS shared_daily_counts (
  day_utc TEXT NOT NULL,
  source TEXT NOT NULL,
  event_type TEXT NOT NULL,
  dimension_key TEXT NOT NULL,
  event_count INTEGER NOT NULL DEFAULT 1 CHECK (event_count >= 0),
  PRIMARY KEY (day_utc, source, event_type, dimension_key)
);

-- The empty table keeps this step repeatable once the old one is gone.
CREATE TABLE IF NOT EXISTS daily_analytics_rollups (
  day_utc TEXT NOT NULL,
  source TEXT NOT NULL,
  event_type TEXT NOT NULL,
  dimension_key TEXT NOT NULL,
  event_count INTEGER NOT NULL
);
INSERT OR IGNORE INTO shared_daily_counts (day_utc, source, event_type, dimension_key, event_count)
SELECT day_utc, source, event_type, dimension_key, event_count FROM daily_analytics_rollups;
DROP TABLE daily_analytics_rollups;

CREATE INDEX IF NOT EXISTS idx_shared_summaries_day ON shared_summaries(day_utc DESC);
CREATE INDEX IF NOT EXISTS idx_shared_events_mode ON shared_events(source, assessment_mode);

CREATE VIEW v_region_cliff_summary AS
SELECT
  ct_region,
  COUNT(*) AS total_runs,
  SUM(is_benefits_cliff) AS cliff_runs,
  ROUND(100.0 * SUM(is_benefits_cliff) / MAX(COUNT(*), 1), 1) AS cliff_rate_pct,
  ROUND(AVG(current_income), 0) AS avg_current_income,
  ROUND(AVG(total_benefits_annual), 0) AS avg_total_benefits,
  ROUND(AVG(emtr_pct), 1) AS avg_emtr_pct
FROM shared_summaries
GROUP BY ct_region;

CREATE VIEW v_program_demand_summary AS
SELECT
  program_key,
  COUNT(*) AS evaluations,
  SUM(CASE WHEN status IN ('eligible', 'near_cliff', 'phase_out') THEN 1 ELSE 0 END) AS eligible_count,
  SUM(CASE WHEN status = 'near_cliff' THEN 1 ELSE 0 END) AS near_cliff_count,
  ROUND(AVG(CASE WHEN annual_value > 0 THEN annual_value END), 0) AS avg_annual_benefit_when_eligible
FROM shared_program_results
GROUP BY program_key;

CREATE VIEW v_source_comparison AS
SELECT
  source,
  assessment_mode,
  COUNT(*) AS total_runs,
  ROUND(AVG(current_income), 0) AS avg_income,
  ROUND(AVG(total_benefits_annual), 0) AS avg_benefits,
  SUM(is_benefits_cliff) AS cliff_runs
FROM shared_summaries
GROUP BY source, assessment_mode;

CREATE VIEW v_assessment_mode_funnel AS
SELECT
  assessment_mode,
  SUM(CASE WHEN event_type = 'assessment_started' THEN 1 ELSE 0 END) AS starts,
  SUM(CASE WHEN event_type = 'assessment_completed' THEN 1 ELSE 0 END) AS completions,
  SUM(CASE WHEN event_type = 'questionnaire_to_calculator_handoff' THEN 1 ELSE 0 END) AS calculator_handoffs,
  SUM(CASE WHEN event_type = 'report_downloaded' THEN 1 ELSE 0 END) AS report_downloads,
  SUM(CASE WHEN event_type = 'report_printed' THEN 1 ELSE 0 END) AS report_prints
FROM shared_events
WHERE source = 'questionnaire'
GROUP BY assessment_mode;

CREATE VIEW v_income_bracket_distribution AS
SELECT
  CASE
    WHEN current_income < 20000 THEN 'Under $20k'
    WHEN current_income < 35000 THEN '$20k-$35k'
    WHEN current_income < 50000 THEN '$35k-$50k'
    WHEN current_income < 75000 THEN '$50k-$75k'
    WHEN current_income < 100000 THEN '$75k-$100k'
    ELSE '$100k+'
  END AS income_bracket,
  COUNT(*) AS submissions,
  SUM(is_benefits_cliff) AS cliff_count,
  ROUND(AVG(total_benefits_annual), 0) AS avg_annual_benefits
FROM shared_summaries
GROUP BY income_bracket;

CREATE VIEW v_daily_activity_summary AS
SELECT
  day_utc,
  source,
  event_type,
  SUM(event_count) AS total_events
FROM shared_daily_counts
GROUP BY day_utc, source, event_type
ORDER BY day_utc DESC;
