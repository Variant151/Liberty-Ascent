SELECT
  source,
  month_utc,
  event_type,
  path,
  topic,
  issue,
  selections AS total_selections
FROM beta_use_case_counts
ORDER BY month_utc DESC, total_selections DESC, event_type, path, topic, issue;
