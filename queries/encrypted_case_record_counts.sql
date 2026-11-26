-- Counts encrypted, opt-in case records by UTC month. This never decrypts answers.
SELECT
  strftime('%Y-%m', created_at, 'unixepoch') AS month_utc,
  COUNT(*) AS encrypted_case_records
FROM encrypted_case_records
GROUP BY month_utc
ORDER BY month_utc DESC;
