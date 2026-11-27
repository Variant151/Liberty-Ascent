SELECT
  month_utc,
  method,
  file_type,
  outcome,
  SUM(selections) AS total_selections
FROM document_upload_counts
GROUP BY month_utc, method, file_type, outcome
ORDER BY month_utc DESC, total_selections DESC;
