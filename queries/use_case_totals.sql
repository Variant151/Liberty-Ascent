SELECT
  month_utc,
  event_type,
  path,
  topic,
  issue,
  SUM(selections) AS total_selections
FROM use_case_counts
GROUP BY month_utc, event_type, path, topic, issue
ORDER BY month_utc DESC, total_selections DESC;
