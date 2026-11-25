SELECT
  topic,
  issue,
  SUM(selections) AS total_selections
FROM use_case_counts
WHERE event_type IN ('benefit_match', 'housing_packet_downloaded', 'housing_packet_printed')
GROUP BY topic, issue
ORDER BY total_selections DESC;
