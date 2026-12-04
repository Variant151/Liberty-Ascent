-- Liberty Ascent — Comprehensive Calculator & Questionnaire Analytics D1 Database
-- Deploy with:
--   npx wrangler d1 create liberty-ascent-calculator-analytics
--   npx wrangler d1 migrations apply liberty-ascent-calculator-analytics --remote

CREATE TABLE IF NOT EXISTS calculator_submissions (
  id TEXT PRIMARY KEY,
  created_at TEXT NOT NULL,
  day_utc TEXT NOT NULL DEFAULT (substr(datetime('now'), 1, 10)),
  session_id TEXT NOT NULL DEFAULT 'web_client',
  source TEXT NOT NULL DEFAULT 'calculator' CHECK (source IN ('calculator', 'questionnaire')),
  assessment_mode TEXT NOT NULL DEFAULT 'calculator' CHECK (assessment_mode IN ('calculator', 'quick', 'full', 'detailed', 'deep')),
  policy_year TEXT NOT NULL DEFAULT '2026-2027',
  scenario_label TEXT,
  ct_region TEXT NOT NULL,
  household_size INTEGER NOT NULL,
  current_income REAL NOT NULL,
  proposed_income REAL,
  fpl_pct REAL,
  smi_pct REAL,
  total_benefits_annual REAL NOT NULL DEFAULT 0,
  current_net_resources REAL NOT NULL,
  proposed_net_resources REAL,
  delta_net_annual REAL,
  emtr_pct REAL,
  is_benefits_cliff INTEGER NOT NULL DEFAULT 0,
  topics_json TEXT NOT NULL DEFAULT '[]',
  input_json TEXT NOT NULL,
  result_json TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS program_eligibility_events (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  submission_id TEXT NOT NULL,
  created_at TEXT NOT NULL,
  day_utc TEXT NOT NULL DEFAULT (substr(datetime('now'), 1, 10)),
  source TEXT NOT NULL DEFAULT 'calculator',
  assessment_mode TEXT NOT NULL DEFAULT 'calculator',
  ct_region TEXT NOT NULL,
  program_key TEXT NOT NULL,
  status TEXT NOT NULL,
  tier_label TEXT,
  monthly_value REAL NOT NULL DEFAULT 0,
  annual_value REAL NOT NULL DEFAULT 0,
  percent_of_metric REAL,
  metric_name TEXT,
  FOREIGN KEY (submission_id) REFERENCES calculator_submissions(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS analytics_events (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  created_at TEXT NOT NULL,
  day_utc TEXT NOT NULL,
  source TEXT NOT NULL CHECK (source IN ('calculator', 'questionnaire', 'site')),
  event_type TEXT NOT NULL CHECK (event_type IN (
    'assessment_started',
    'assessment_completed',
    'questionnaire_to_calculator_handoff',
    'calculator_evaluated',
    'calculator_preset_used',
    'pdf_exported',
    'talking_points_viewed',
    'report_downloaded',
    'report_printed',
    'resource_clicked'
  )),
  assessment_mode TEXT NOT NULL DEFAULT 'none',
  ct_region TEXT NOT NULL DEFAULT 'unknown',
  metadata_json TEXT NOT NULL DEFAULT '{}'
);

CREATE TABLE IF NOT EXISTS daily_analytics_rollups (
  day_utc TEXT NOT NULL,
  source TEXT NOT NULL,
  event_type TEXT NOT NULL,
  dimension_key TEXT NOT NULL DEFAULT 'all',
  event_count INTEGER NOT NULL DEFAULT 1 CHECK (event_count >= 0),
  PRIMARY KEY (day_utc, source, event_type, dimension_key)
);

CREATE INDEX IF NOT EXISTS idx_calc_sub_created_at ON calculator_submissions(created_at DESC);
CREATE INDEX IF NOT EXISTS idx_calc_sub_day ON calculator_submissions(day_utc DESC);
CREATE INDEX IF NOT EXISTS idx_calc_sub_region ON calculator_submissions(ct_region);
CREATE INDEX IF NOT EXISTS idx_calc_sub_source_mode ON calculator_submissions(source, assessment_mode);
CREATE INDEX IF NOT EXISTS idx_calc_sub_cliff ON calculator_submissions(is_benefits_cliff);
CREATE INDEX IF NOT EXISTS idx_prog_ev_key ON program_eligibility_events(program_key, status);
CREATE INDEX IF NOT EXISTS idx_prog_ev_sub ON program_eligibility_events(submission_id);
CREATE INDEX IF NOT EXISTS idx_analytics_events_day ON analytics_events(day_utc DESC, event_type);

CREATE VIEW IF NOT EXISTS v_region_cliff_summary AS
SELECT
  ct_region,
  COUNT(*) AS total_runs,
  SUM(is_benefits_cliff) AS cliff_runs,
  ROUND(100.0 * SUM(is_benefits_cliff) / MAX(COUNT(*), 1), 1) AS cliff_rate_pct,
  ROUND(AVG(current_income), 0) AS avg_current_income,
  ROUND(AVG(total_benefits_annual), 0) AS avg_total_benefits,
  ROUND(AVG(emtr_pct), 1) AS avg_emtr_pct
FROM calculator_submissions
GROUP BY ct_region;

CREATE VIEW IF NOT EXISTS v_program_demand_summary AS
SELECT
  program_key,
  COUNT(*) AS evaluations,
  SUM(CASE WHEN status IN ('eligible', 'near_cliff', 'phase_out') THEN 1 ELSE 0 END) AS eligible_count,
  SUM(CASE WHEN status = 'near_cliff' THEN 1 ELSE 0 END) AS near_cliff_count,
  ROUND(AVG(CASE WHEN annual_value > 0 THEN annual_value END), 0) AS avg_annual_benefit_when_eligible
FROM program_eligibility_events
GROUP BY program_key;

CREATE VIEW IF NOT EXISTS v_source_comparison AS
SELECT
  source,
  assessment_mode,
  COUNT(*) AS total_runs,
  ROUND(AVG(current_income), 0) AS avg_income,
  ROUND(AVG(total_benefits_annual), 0) AS avg_benefits,
  SUM(is_benefits_cliff) AS cliff_runs
FROM calculator_submissions
GROUP BY source, assessment_mode;

CREATE VIEW IF NOT EXISTS v_assessment_mode_funnel AS
SELECT
  assessment_mode,
  SUM(CASE WHEN event_type = 'assessment_started' THEN 1 ELSE 0 END) AS starts,
  SUM(CASE WHEN event_type = 'assessment_completed' THEN 1 ELSE 0 END) AS completions,
  SUM(CASE WHEN event_type = 'questionnaire_to_calculator_handoff' THEN 1 ELSE 0 END) AS calculator_handoffs,
  SUM(CASE WHEN event_type = 'report_downloaded' THEN 1 ELSE 0 END) AS report_downloads,
  SUM(CASE WHEN event_type = 'report_printed' THEN 1 ELSE 0 END) AS report_prints
FROM analytics_events
WHERE source = 'questionnaire'
GROUP BY assessment_mode;

CREATE VIEW IF NOT EXISTS v_income_bracket_distribution AS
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
FROM calculator_submissions
GROUP BY income_bracket;

CREATE VIEW IF NOT EXISTS v_daily_activity_summary AS
SELECT
  day_utc,
  source,
  event_type,
  SUM(event_count) AS total_events
FROM daily_analytics_rollups
GROUP BY day_utc, source, event_type
ORDER BY day_utc DESC;
