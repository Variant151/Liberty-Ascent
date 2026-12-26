/** Read-only report queries for /admin. Every query is a total; no single run is ever listed. */
export const RANGES = [7, 30, 90];

export function reportOptions(request, env, release) {
  const params = new URL(request.url).searchParams;
  const asked = params.get('site');
  const site = asked === 'main' || asked === 'beta' ? asked : release === 'live' ? 'main' : 'beta';
  const days = RANGES.includes(Number(params.get('days'))) ? Number(params.get('days')) : 30;
  const today = new Date().toISOString().slice(0, 10);
  const since = new Date(Date.parse(today) - (days - 1) * 86_400_000).toISOString().slice(0, 10);
  return {
    site,
    days,
    since,
    today,
    databases: site === 'main'
      ? { counts: env.DB, calculator: env.CALC_ANALYTICS_DB }
      : { counts: env.BETA_COUNTS_DB, calculator: env.BETA_CALC_ANALYTICS_DB },
  };
}

async function rows(db, sql, ...values) {
  return (await db.prepare(sql).bind(...values).all()).results ?? [];
}

export function readDailyCounts({ databases, since }) {
  return rows(
    databases.calculator,
    `SELECT day_utc, source, event_type, dimension_key, event_count FROM shared_daily_counts
     WHERE day_utc >= ? ORDER BY day_utc, source, event_type, dimension_key`,
    since,
  );
}

/** Each section is { rows } or { error: true }, so one missing table can't blank the page. */
export async function readReport(options) {
  const { databases: { calculator, counts }, since } = options;
  const month = since.slice(0, 7);
  const queries = {
    daily: () => readDailyCounts(options),
    summary: () => rows(
      calculator,
      `SELECT COUNT(*) AS total, COALESCE(SUM(is_benefits_cliff), 0) AS cliffs
       FROM shared_summaries WHERE day_utc >= ?`,
      since,
    ),
    programs: () => rows(
      calculator,
      `SELECT p.program_key AS name,
         SUM(CASE WHEN p.status IN ('eligible', 'near_cliff', 'phase_out') THEN 1 ELSE 0 END) AS total
       FROM shared_program_results p JOIN shared_summaries s ON s.id = p.submission_id
       WHERE s.day_utc >= ? GROUP BY p.program_key ORDER BY total DESC, name`,
      since,
    ),
    regions: () => rows(
      calculator,
      `SELECT ct_region AS name, COUNT(*) AS total, SUM(is_benefits_cliff) AS cliffs
       FROM shared_summaries WHERE day_utc >= ? GROUP BY ct_region ORDER BY total DESC, name`,
      since,
    ),
    interest: () => rows(
      counts,
      `SELECT category AS name, SUM(selections) AS total FROM interest_counts
       WHERE month_utc >= ? GROUP BY category ORDER BY total DESC, name`,
      month,
    ),
    topics: () => rows(
      counts,
      `SELECT topic AS name, SUM(selections) AS total FROM use_case_counts
       WHERE month_utc >= ? AND topic <> 'none' GROUP BY topic ORDER BY total DESC, name LIMIT 8`,
      month,
    ),
    uploads: () => rows(
      counts,
      `SELECT method || '_' || outcome AS name, SUM(selections) AS total FROM document_upload_counts
       WHERE month_utc >= ? GROUP BY method, outcome ORDER BY total DESC, name`,
      month,
    ),
  };
  return Object.fromEntries(await Promise.all(Object.entries(queries).map(async ([name, read]) => {
    try {
      return [name, { rows: await read() }];
    } catch (error) {
      console.error(`Admin report "${name}" failed: ${error.message}`);
      return [name, { error: true }];
    }
  })));
}
