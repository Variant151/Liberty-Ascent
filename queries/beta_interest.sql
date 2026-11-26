SELECT
  source,
  month_utc,
  category,
  selections AS total_selections
FROM beta_interest_counts
ORDER BY month_utc DESC, total_selections DESC, category;
