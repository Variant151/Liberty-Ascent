/**
 * Queries and tables for /admin/analytics. The page and the CSV both use the tables
 * built here, so they always show the same numbers.
 *
 * A table is { report, title, note, head, rows, bar }. A row is [label, ...cells] and a
 * cell is { value, as }, NONE when there is nothing to divide, or null when the group is too
 * small to show.
 */
import { REGIONS, REPORT_EVENTS, SCREENER_MODES, TOOL_OPENED, TOOL_OPENS } from '../../shared/codes.mjs';
import { nameOf } from './admin-ui.js';
import { databasesFor } from './site-databases.js';
import { GROUPS, LIKELY, SMALLEST_GROUP } from './summary-groups.js';

export const REPORTS = {
  all: 'Everything',
  trends: 'Changes over time',
  funnel: 'Where people stop',
  money: 'Raises and benefits cliffs',
  households: 'Income and household size',
  programs: 'Programs',
  regions: 'Regions',
  topics: 'Reasons and topics',
  permanent: 'Totals kept for good',
};
export const PERIODS = { 7: 'Last 7 days', 30: 'Last 30 days', 90: 'Last 90 days', 365: 'Last 12 months', all: 'All time' };
export const TOOLS = {
  all: 'Screener and calculator', screener: 'Screener, any length', quick: 'Quick screener', full: 'Full screener', deep: 'Deep screener', calculator: 'Calculator',
};
const DAY = 86_400_000;
const monthLabel = (month) => new Date(`${month}-01T00:00:00Z`).toLocaleDateString('en-US', { month: 'short', year: 'numeric', timeZone: 'UTC' });
const isoDay = (time) => new Date(time).toISOString().slice(0, 10);

export function analyticsOptions(request, env, release) {
  const params = new URL(request.url).searchParams;
  const pick = (name, allowed, fallback) => (allowed.includes(params.get(name)) ? params.get(name) : fallback);
  const site = pick('site', ['beta', 'main'], release === 'live' ? 'main' : 'beta');
  const days = pick('days', Object.keys(PERIODS), '30');
  const today = isoDay(Date.now());
  const since = days === 'all' ? '2000-01-01' : isoDay(Date.parse(today) - (days - 1) * DAY);
  return {
    site,
    days,
    report: pick('report', Object.keys(REPORTS), 'all'),
    tool: pick('tool', Object.keys(TOOLS), 'all'),
    region: pick('region', REGIONS, 'all'),
    today,
    since,
    before: days === 'all' ? since : isoDay(Date.parse(since) - days * DAY),
    databases: databasesFor(site, env),
  };
}

/** Adds the chosen tool to a WHERE clause. The values come from fixed lists. */
function toolFilter(tool) {
  if (tool === 'all') return '';
  if (tool === 'screener') return " AND source = 'questionnaire'";
  if (tool === 'calculator') return " AND source = 'calculator'";
  return ` AND source = 'questionnaire' AND assessment_mode = '${tool}'`;
}

export async function readAnalytics({ databases, report, tool, region, since, before }) {
  const query = async (db, sql, ...values) => (await db.prepare(sql).bind(...values).all()).results ?? [];
  const chosen = `day_utc >= ?${toolFilter(tool)}${region === 'all' ? '' : ` AND ct_region = '${region}'`}`;
  const results = (sql, from = since) => query(databases.calculator, sql.replace('CHOSEN', chosen), from);
  const grouped = (group, extra = '') => results(
    `SELECT ${group} AS name, COUNT(*) AS total, SUM(is_benefits_cliff) AS cliffs, AVG(total_benefits_annual) AS benefits,
       AVG(delta_net_annual) AS net, AVG(current_income) AS income
     FROM shared_summaries WHERE CHOSEN${extra} GROUP BY name`,
  );
  const monthly = (sql) => query(databases.counts, sql, since.slice(0, 7));

  const queries = {
    days: ['all', () => results(
      `SELECT day_utc, COUNT(*) AS total, SUM(is_benefits_cliff) AS cliffs, SUM(total_benefits_annual) AS benefits
       FROM shared_summaries WHERE CHOSEN GROUP BY day_utc`,
      before,
    )],
    // A start is recorded before the region is known, so events can't follow the region filter.
    events: ['all', () => query(
      databases.calculator,
      `SELECT day_utc, source, event_type, assessment_mode, COUNT(*) AS total FROM shared_events
       WHERE day_utc >= ?${toolFilter(tool)} GROUP BY day_utc, source, event_type, assessment_mode`,
      before,
    )],
    raises: ['money', () => grouped(GROUPS.raise, " AND source = 'calculator'")],
    kept: ['money', () => grouped(GROUPS.raise_kept, ' AND proposed_income > current_income')],
    incomes: ['money,households', () => grouped(GROUPS.income)],
    sizes: ['households', () => grouped(GROUPS.household_size)],
    poverty: ['households', () => grouped(GROUPS.poverty)],
    regions: ['regions', () => grouped(GROUPS.region)],
    programs: ['programs,regions', () => results(
      `SELECT p.program_key AS name, s.ct_region AS region, COUNT(*) AS total,
         SUM(p.status IN ${LIKELY}) AS likely, SUM(p.status = 'near_cliff') AS near, SUM(p.status = 'phase_out') AS phasing,
         SUM(CASE WHEN p.status IN ${LIKELY} THEN p.annual_value ELSE 0 END) AS value,
         SUM(p.status IN ${LIKELY} AND p.annual_value > 0) AS valued
       FROM (SELECT id, ct_region FROM shared_summaries WHERE CHOSEN) s
       JOIN shared_program_results p ON p.submission_id = s.id GROUP BY p.program_key, s.ct_region`,
    )],
    permanent: ['permanent', () => query(
      databases.calculator,
      `SELECT period AS name, results AS total, cliffs, avg_income AS income, avg_benefits AS benefits
       FROM permanent_totals WHERE breakdown = 'all' ORDER BY period`,
    )],
    opens: ['topics', () => query(
      databases.calculator,
      `SELECT dimension_key AS name, SUM(event_count) AS total, SUM(CASE WHEN source = 'questionnaire' THEN event_count ELSE 0 END) AS results
       FROM shared_daily_counts WHERE day_utc >= ? AND event_type = '${TOOL_OPENED}' GROUP BY name`,
      since,
    )],
    reasons: ['topics', () => monthly('SELECT category AS name, SUM(selections) AS total FROM interest_counts WHERE month_utc >= ? GROUP BY name ORDER BY total DESC, name')],
    actions: ['topics', () => monthly('SELECT event_type AS name, SUM(selections) AS total FROM use_case_counts WHERE month_utc >= ? GROUP BY name ORDER BY total DESC, name')],
    topics: ['topics', () => monthly("SELECT topic AS name, SUM(selections) AS total FROM use_case_counts WHERE month_utc >= ? AND topic <> 'none' GROUP BY name ORDER BY total DESC, name")],
    issues: ['topics', () => monthly("SELECT issue AS name, SUM(selections) AS total FROM use_case_counts WHERE month_utc >= ? AND issue <> 'none' GROUP BY name ORDER BY total DESC, name")],
    uploads: ['topics', () => monthly("SELECT method || '_' || outcome AS name, SUM(selections) AS total FROM document_upload_counts WHERE month_utc >= ? GROUP BY method, outcome ORDER BY total DESC, name")],
  };
  const needed = Object.entries(queries).filter(([, [reports]]) => reports === 'all' || report === 'all' || reports.split(',').includes(report));
  return Object.fromEntries(await Promise.all(needed.map(async ([name, [, read]]) => {
    try {
      return [name, await read()];
    } catch (error) {
      console.error(`Advanced analytics "${name}" failed: ${error.message}`);
      return [name, null];
    }
  })));
}

export const NONE = { value: '', as: '' };
const count = (value) => ({ value, as: 'count' });
const share = (part, whole) => (whole ? { value: Math.round((1000 * part) / whole) / 10, as: 'percent' } : NONE);
const money = (value) => ({ value: Math.round(value / 100) * 100, as: 'money' });
const add = (rows, field = 'total') => rows.reduce((sum, row) => sum + (Number(row[field]) || 0), 0);

/** Headline numbers for this period and the one before it. */
export function buildHeadlines(data, { since, days }) {
  if (!data.events || !data.days) return null;
  const measure = (inPeriod) => {
    const events = data.events.filter(inPeriod);
    const results = data.days.filter(inPeriod);
    const screener = (type) => add(events.filter((row) => row.source === 'questionnaire' && row.event_type === type));
    const total = add(results);
    const enough = total >= SMALLEST_GROUP;
    const started = screener('assessment_started');
    const finished = screener('assessment_completed');
    return {
      started: count(started),
      finished: count(finished),
      rate: share(finished, started),
      saved: count(add(events.filter((row) => REPORT_EVENTS.includes(row.event_type)))),
      results: count(total),
      cliffs: enough || !total ? share(add(results, 'cliffs'), total) : null,
      benefits: enough ? money(add(results, 'benefits') / total) : total ? null : NONE,
    };
  };
  const now = measure((row) => row.day_utc >= since);
  const previous = days === 'all' ? null : measure((row) => row.day_utc < since);
  return [
    ['Screeners started', 'started'], ['Screeners finished', 'finished'], ['Finish rate', 'rate'], ['Reports saved', 'saved'],
    ['Results shared', 'results'], ['Showed a benefits cliff', 'cliffs'], ['Average yearly benefits', 'benefits'],
  ].map(([label, key]) => ({ label, now: now[key], previous: previous && previous[key] }));
}

/** Days up to 30, weeks up to 90, then months, with the empty ones included. */
export function buildTrends(data, { since, today, days }) {
  if (!data.events || !data.days) return null;
  const inPeriod = (row) => row.day_utc >= since;
  const events = data.events.filter(inPeriod);
  const results = data.days.filter(inPeriod);
  const seen = [...events, ...results].map((row) => row.day_utc).sort();
  const start = days === 'all' ? seen[0] ?? today : since;
  const long = days === '365' || days === 'all';
  const unit = long ? 'month' : days === '90' ? 'week' : 'day';
  const keyOf = (day) => (long ? day.slice(0, 7)
    : unit === 'week' ? isoDay(Date.parse(start) + Math.floor((Date.parse(day) - Date.parse(start)) / (7 * DAY)) * 7 * DAY) : day);
  const keys = new Set();
  for (let time = Date.parse(start); time <= Date.parse(today); time += DAY) keys.add(keyOf(isoDay(time)));
  const label = (key) => (long
    ? monthLabel(key)
    : `${unit === 'week' ? 'Week of ' : ''}${new Date(`${key}T00:00:00Z`).toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' })}`);
  const series = (title, rows) => {
    const totals = new Map([...keys].map((key) => [key, 0]));
    for (const row of rows) totals.set(keyOf(row.day_utc), totals.get(keyOf(row.day_utc)) + row.total);
    return { title, unit, points: [...totals].map(([key, total]) => ({ label: label(key), total })) };
  };
  const type = (name) => events.filter((row) => row.source === 'questionnaire' && row.event_type === name);
  return [
    series('Screeners started', type('assessment_started')),
    series('Screeners finished', type('assessment_completed')),
    series('Results shared', results),
    series('Reports saved', events.filter((row) => REPORT_EVENTS.includes(row.event_type))),
  ];
}

function eventTables(data, { since, tool }) {
  if (!data.events) return [{ report: 'funnel', title: 'Screener steps', error: true }];
  const events = data.events.filter((row) => row.day_utc >= since);
  const screener = (type, mode) => add(events.filter((row) => row.source === 'questionnaire' && row.event_type === type && (!mode || row.assessment_mode === mode)));
  const saved = (mode) => screener('report_downloaded', mode) + screener('report_printed', mode);
  const started = screener('assessment_started');
  const steps = [
    ['Started the screener', started], ['Reached their results', screener('assessment_completed')],
    ['Saved or printed the report', saved()], ['Went on to the calculator', screener('questionnaire_to_calculator_handoff')],
  ];
  const calculator = (type) => add(events.filter((row) => row.source === 'calculator' && row.event_type === type));
  const weekdays = Array.from({ length: 7 }, (_, day) => add(events.filter((row) => new Date(`${row.day_utc}T00:00:00Z`).getUTCDay() === day)));
  const tables = [];
  if (tool !== 'calculator') {
    tables.push({
      report: 'funnel', title: 'Screener steps', note: 'The last two steps are separate choices, so one person can do both.',
      head: ['Step', 'Count', 'Of starts'], bar: true, rows: steps.map(([name, total]) => [name, count(total), share(total, started)]),
    }, {
      report: 'funnel', title: 'Screener by length', note: 'Someone who switches to a longer screener partway can finish at a length they did not start.',
      head: ['Length', 'Started', 'Finished', 'Finish rate', 'Saved a report', 'To calculator'],
      rows: SCREENER_MODES.filter((mode) => events.some((row) => row.source === 'questionnaire' && row.assessment_mode === mode)).map((mode) => [
        nameOf(mode), count(screener('assessment_started', mode)), count(screener('assessment_completed', mode)),
        share(screener('assessment_completed', mode), screener('assessment_started', mode)), count(saved(mode)),
        count(screener('questionnaire_to_calculator_handoff', mode)),
      ]),
    });
  }
  if (tool === 'all' || tool === 'calculator') {
    tables.push({
      report: 'funnel', title: 'What people do in the calculator', head: ['Action', 'Count'], bar: true,
      rows: [['Tried an example household', 'calculator_preset_used'], ['Opened the talking points', 'talking_points_viewed'], ['Saved the PDF', 'pdf_exported']]
        .map(([name, type]) => [name, count(calculator(type))]),
    });
  }
  tables.push({
    report: 'trends', title: 'Days of the week', note: 'All recorded actions. Days change at midnight UTC, which is evening in Connecticut.', head: ['Day', 'Actions'], bar: true,
    rows: ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'].map((name, day) => [name, count(weekdays[day])]),
  });
  return tables;
}

function groupTable({ rows, names, columns, ...table }) {
  if (!rows) return { ...table, error: true };
  const makers = {
    cliffs: ['Benefits cliff', (row) => share(row.cliffs, row.total)],
    benefits: ['Avg. yearly benefits', (row) => money(row.benefits)],
    net: ['Avg. change after raise', (row) => money(row.net)],
    income: ['Avg. income', (row) => money(row.income)],
  };
  const total = add(rows);
  return {
    ...table,
    small: total > 0 && total < SMALLEST_GROUP ? total : 0,
    bar: true,
    head: [table.head, 'Results', 'Share', ...columns.map((key) => makers[key][0])],
    rows: Object.entries(names).map(([key, name]) => {
      const row = rows.find((item) => String(item.name) === key) ?? { total: 0 };
      const detail = (column) => (row.total >= SMALLEST_GROUP ? makers[column][1](row) : null);
      return [name, count(row.total), share(row.total, total), ...columns.map((column) => (row.total ? detail(column) : NONE))];
    }),
  };
}

function programTables({ programs }) {
  const failed = [{ report: 'programs', title: 'Program results', error: true }, { report: 'regions', title: 'Likely programs by region', error: true }];
  if (!programs) return failed;
  const keys = [...new Set(programs.map((row) => row.name))];
  const of = (name) => programs.filter((row) => row.name === name);
  keys.sort((one, two) => add(of(two), 'likely') - add(of(one), 'likely') || one.localeCompare(two));
  // Every shared result has one row for each program.
  const total = keys.length ? add(of(keys[0])) : 0;
  const small = total > 0 && total < SMALLEST_GROUP ? total : 0;
  return [{
    report: 'programs', title: 'Program results', small, bar: true,
    note: '"Close to the limit" and "Phasing out" are part of "Likely". They show where a small raise could cost someone a program.',
    head: ['Program', 'Likely', 'Of results', 'Close to the limit', 'Phasing out', 'Avg. yearly value'],
    rows: keys.map((key) => {
      const rows = of(key);
      const valued = add(rows, 'valued');
      return [nameOf(key), count(add(rows, 'likely')), share(add(rows, 'likely'), total), count(add(rows, 'near')), count(add(rows, 'phasing')),
        !valued ? NONE : valued >= SMALLEST_GROUP ? money(add(rows, 'value') / valued) : null];
    }),
  }, {
    report: 'regions', title: 'Likely programs by region', small, heat: true, note: 'The share of each region\'s results that showed the program as likely.',
    head: ['Program', ...REGIONS.map(nameOf)],
    rows: keys.map((key) => [nameOf(key), ...REGIONS.map((area) => {
      const rows = of(key).filter((row) => row.region === area);
      return !rows.length ? NONE : add(rows) >= SMALLEST_GROUP ? share(add(rows, 'likely'), add(rows)) : null;
    })]),
  }];
}

const INCOMES = {
  under_20k: 'Under $20,000', '20k_to_35k': '$20,000 to $34,999', '35k_to_50k': '$35,000 to $49,999',
  '50k_to_75k': '$50,000 to $74,999', '75k_to_100k': '$75,000 to $99,999', '100k_and_up': '$100,000 or more',
};

export function buildTables(data, options) {
  const listed = (rows, title, head) => (rows
    ? { report: 'topics', title, head: [head, 'Count', 'Share'], bar: true, rows: rows.map((row) => [nameOf(row.name), count(row.total), share(row.total, add(rows))]) }
    : { report: 'topics', title, error: true });
  const { report } = options;
  const wanted = (name) => report === 'all' || report === name;
  const tables = eventTables(data, options);
  if (wanted('money')) {
    if (options.tool === 'all' || options.tool === 'calculator') {
      tables.push(groupTable({
        report: 'money', title: 'Size of the raise people try', note: 'From the calculator, where visitors choose the new income.', head: 'Raise',
        names: { none: 'No raise, or a pay cut', up_to_5k: 'Up to $5,000', '5k_to_10k': '$5,001 to $10,000', '10k_to_20k': '$10,001 to $20,000', over_20k: 'More than $20,000' },
        rows: data.raises, columns: ['cliffs', 'net'],
      }));
    }
    tables.push(groupTable({
      report: 'money', title: 'How much of a raise people keep', note: 'After lost benefits and taxes. The screener always tests a raise of $10,000.', head: 'Result',
      names: { over_75_pct: 'Keep more than 75%', '51_to_75_pct': 'Keep 51% to 75%', '1_to_50_pct': 'Keep 1% to 50%', nothing: 'Keep nothing, or lose money' },
      rows: data.kept, columns: ['net', 'income'],
    }));
    tables.push(groupTable({ report: 'money', title: 'Benefits cliffs by income', head: 'Yearly income', names: INCOMES, rows: data.incomes, columns: ['cliffs', 'net'] }));
  }
  if (wanted('households')) {
    tables.push(
      groupTable({ report: 'households', title: 'Yearly income', head: 'Yearly income', names: INCOMES, rows: data.incomes, columns: ['benefits'] }),
      groupTable({
        report: 'households', title: 'Household size', head: 'People', rows: data.sizes, columns: ['income', 'benefits'],
        names: { 1: '1 person', 2: '2 people', 3: '3 people', 4: '4 people', 5: '5 people', 6: '6 or more' },
      }),
      groupTable({
        report: 'households', title: 'Income against the poverty level', head: 'Federal poverty level', rows: data.poverty, columns: ['cliffs', 'benefits'],
        names: {
          under_100_pct: 'Under 100%', '100_to_199_pct': '100% to 199%', '200_to_299_pct': '200% to 299%', '300_to_399_pct': '300% to 399%', '400_pct_and_up': '400% or more',
        },
      }),
    );
  }
  if (wanted('regions')) {
    tables.push(groupTable({
      report: 'regions', title: 'Results by region', note: 'Care 4 Kids regions.', head: 'Region', rows: data.regions, columns: ['cliffs', 'income', 'benefits'],
      names: Object.fromEntries(REGIONS.map((area) => [area, nameOf(area)])),
    }));
  }
  if (wanted('programs') || wanted('regions')) tables.push(...programTables(data));
  if (wanted('topics')) {
    const opens = TOOL_OPENS.map((name) => data.opens?.find((row) => row.name === name) ?? { name, total: 0, results: 0 });
    tables.push(
      data.opens ? {
        report: 'topics', title: 'After-screener tools opened', note: 'Counted by day, unlike the other tables here.', bar: true,
        head: ['Tool', 'Opened', 'Share', 'From screener results'],
        rows: opens.map((row) => [nameOf(row.name), count(row.total), share(row.total, add(opens)), count(row.results)]),
      } : { report: 'topics', title: 'After-screener tools opened', error: true },
      listed(data.reasons, 'Reasons for visiting', 'Reason'), listed(data.topics, 'Topics', 'Topic'), listed(data.issues, 'Problems people came with', 'Problem'),
      listed(data.actions, 'What people did', 'Action'), listed(data.uploads, 'Document photos and files', 'File'),
    );
  }
  if (wanted('permanent')) {
    for (const [title, length] of [['Results by year', 4], ['Results by month', 7]]) {
      const rows = data.permanent?.filter((row) => row.name.length === length);
      tables.push(rows ? {
        report: 'permanent', title, bar: true, head: [length === 4 ? 'Year' : 'Month', 'Results', 'Benefits cliff', 'Avg. income', 'Avg. yearly benefits'],
        rows: rows.map((row) => [length === 4 ? row.name : monthLabel(row.name), count(row.total), share(row.cliffs, row.total), money(row.income), money(row.benefits)]),
      } : { report: 'permanent', title, error: true });
    }
  }
  return tables.filter((table) => wanted(table.report));
}
