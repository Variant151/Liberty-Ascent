/**
 * How shared summaries are grouped. /admin/analytics and the permanent totals both use these,
 * so their groups always match. The codes are stored for good: add new ones instead of changing
 * what an existing one means.
 */
import { LIKELY_STATUSES } from '../../shared/codes.mjs';

/** Averages and rates for fewer results than this could describe one household, so they are hidden or not kept. */
export const SMALLEST_GROUP = 5;

export const LIKELY = `('${LIKELY_STATUSES.join("', '")}')`;

/** SQL for each group. A result that doesn't belong in a breakdown is NULL. */
export const GROUPS = {
  tool: "CASE WHEN source = 'calculator' THEN 'calculator' ELSE assessment_mode END",
  region: 'ct_region',
  household_size: 'MIN(household_size, 6)',
  income: `CASE WHEN current_income < 20000 THEN 'under_20k' WHEN current_income < 35000 THEN '20k_to_35k'
    WHEN current_income < 50000 THEN '35k_to_50k' WHEN current_income < 75000 THEN '50k_to_75k'
    WHEN current_income < 100000 THEN '75k_to_100k' ELSE '100k_and_up' END`,
  poverty: `CASE WHEN fpl_pct < 100 THEN 'under_100_pct' WHEN fpl_pct < 200 THEN '100_to_199_pct'
    WHEN fpl_pct < 300 THEN '200_to_299_pct' WHEN fpl_pct < 400 THEN '300_to_399_pct' ELSE '400_pct_and_up' END`,
  // Only calculator visitors choose the new income. The screener always tests the same raise.
  raise: `CASE WHEN source <> 'calculator' THEN NULL WHEN proposed_income <= current_income THEN 'none'
    WHEN proposed_income - current_income <= 5000 THEN 'up_to_5k' WHEN proposed_income - current_income <= 10000 THEN '5k_to_10k'
    WHEN proposed_income - current_income <= 20000 THEN '10k_to_20k' ELSE 'over_20k' END`,
  raise_kept: `CASE WHEN proposed_income <= current_income THEN NULL WHEN emtr_pct < 25 THEN 'over_75_pct'
    WHEN emtr_pct < 50 THEN '51_to_75_pct' WHEN emtr_pct < 100 THEN '1_to_50_pct' ELSE 'nothing' END`,
};
