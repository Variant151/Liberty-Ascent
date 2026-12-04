SELECT
  ct_region,
  household_size,
  ROUND(AVG(current_income), 0) AS avg_start_income,
  ROUND(AVG(proposed_income), 0) AS avg_proposed_income,
  ROUND(AVG(delta_net_annual), 0) AS avg_net_loss,
  COUNT(*) AS cliff_count
FROM calculator_submissions
WHERE is_benefits_cliff = 1
GROUP BY ct_region, household_size
ORDER BY cliff_count DESC;
