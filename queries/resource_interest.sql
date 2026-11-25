SELECT
  topic AS resource_category,
  SUM(selections) AS total_opens
FROM use_case_counts
WHERE event_type = 'resource_opened'
GROUP BY topic
ORDER BY total_opens DESC;
