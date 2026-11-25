SELECT
  topic AS resource_category,
  issue AS action_type,
  SUM(selections) AS total_opens
FROM use_case_counts
WHERE event_type = 'resource_opened'
GROUP BY topic, issue
ORDER BY total_opens DESC;
