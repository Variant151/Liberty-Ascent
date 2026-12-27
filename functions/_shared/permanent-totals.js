/**
 * Counts each finished month and year of shared summaries into totals that are kept for good.
 * Months keep the main breakdowns. Years add detail, because a year has enough results for it.
 */
import { GROUPS, LIKELY, SMALLEST_GROUP } from './summary-groups.js';

const MONTHLY = { totals: ['all', 'tool', 'region', 'income', 'household_size'], programs: ['all'] };
const YEARLY = {
  totals: [
    ...MONTHLY.totals, 'poverty', 'raise', 'raise_kept',
    'region+income', 'region+household_size', 'income+household_size', 'income+raise',
  ],
  programs: ['all', 'region', 'income', 'household_size'],
};

const groupSql = (breakdown) => (breakdown === 'all' ? "'all'"
  : breakdown.split('+').map((name) => `(${GROUPS[name]})`).join(" || '+' || "));

const rounded = (sql, step) => `CAST(ROUND(${sql} / ${step}.0) * ${step} AS INTEGER)`;

function periodAfter(period) {
  const [year, month] = period.split('-').map(Number);
  if (!month) return String(year + 1);
  return month === 12 ? `${year + 1}-01` : `${year}-${String(month + 1).padStart(2, '0')}`;
}

/** The oldest finished month or year that has not been counted, or undefined. */
export async function nextPeriod(db, today) {
  const { results: [{ first }] } = await db.prepare('SELECT MIN(day_utc) AS first FROM shared_summaries').all();
  const { results } = await db.prepare('SELECT period FROM permanent_periods').all();
  if (!first) return undefined;
  const counted = new Set(results.map((row) => row.period));
  const waiting = [];
  for (const length of [7, 4]) {
    for (let period = first.slice(0, length); period < today.slice(0, length); period = periodAfter(period)) {
      if (!counted.has(period)) waiting.push(period);
    }
  }
  return waiting.sort((one, two) => periodAfter(one).localeCompare(periodAfter(two)) || two.length - one.length)[0];
}

/** Statements that count one period. Running them twice changes nothing. */
export function countPeriod(db, period, today) {
  const { totals, programs } = period.length === 4 ? YEARLY : MONTHLY;
  // Days sort as text, so '2027-03' to '2027-04' covers every day in March.
  const range = [period, periodAfter(period)];
  const inPeriod = 'day_utc >= ? AND day_utc < ?';
  return [
    ...totals.map((breakdown) => db.prepare(
      `INSERT OR IGNORE INTO permanent_totals
         (period, breakdown, group_name, results, cliffs, avg_income, avg_benefits, avg_net_change)
       SELECT ?, ?, name, COUNT(*), SUM(is_benefits_cliff), ${rounded('AVG(current_income)', 1000)},
         ${rounded('AVG(total_benefits_annual)', 1000)}, ${rounded('AVG(delta_net_annual)', 1000)}
       FROM (SELECT *, ${groupSql(breakdown)} AS name FROM shared_summaries WHERE ${inPeriod})
       WHERE name IS NOT NULL GROUP BY name HAVING COUNT(*) >= ${SMALLEST_GROUP}`,
    ).bind(period, breakdown, ...range)),
    ...programs.map((breakdown) => db.prepare(
      `INSERT OR IGNORE INTO permanent_program_totals
         (period, breakdown, group_name, program_key, results, likely, near_cliff, phase_out, avg_value)
       SELECT ?, ?, s.name, p.program_key, COUNT(*), SUM(p.status IN ${LIKELY}), SUM(p.status = 'near_cliff'), SUM(p.status = 'phase_out'),
         CASE WHEN SUM(p.status IN ${LIKELY} AND p.annual_value > 0) >= ${SMALLEST_GROUP}
           THEN ${rounded(`AVG(CASE WHEN p.status IN ${LIKELY} AND p.annual_value > 0 THEN p.annual_value END)`, 100)} END
       FROM (SELECT id, ${groupSql(breakdown)} AS name FROM shared_summaries WHERE ${inPeriod}) s
       JOIN shared_program_results p ON p.submission_id = s.id
       GROUP BY s.name, p.program_key HAVING COUNT(*) >= ${SMALLEST_GROUP}`,
    ).bind(period, breakdown, ...range)),
    db.prepare('INSERT OR IGNORE INTO permanent_periods (period, counted_on) VALUES (?, ?)').bind(period, today),
  ];
}
