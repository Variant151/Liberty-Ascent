import { siteDatabases } from '../_shared/site-databases.js';

const EVENT_TYPES = [
  'path_selected',
  'benefit_match',
  'resource_opened',
  'notice_helper_opened',
  'housing_packet_downloaded',
  'housing_packet_printed',
];
const PATHS = ['benefits', 'housing', 'unsure', 'resources'];
const TOPICS = [
  'none', 'snap', 'husky', 'energy', 'cash', 'unemployment', 'other',
  'basic_needs', 'health', 'housing_utilities', 'income_work', 'family_safety', 'specialized', 'legal_help',
];
const ISSUES = [
  'none', 'apply', 'renewal', 'documents', 'change', 'denial_overpayment', 'unsure',
  'eviction_notice', 'court_papers', 'lockout', 'repairs', 'rent_dispute', 'subsidy', 'shelter', 'other',
];

function json(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
      'X-Content-Type-Options': 'nosniff',
    },
  });
}

export async function onRequest({ request, env }) {
  if (request.method !== 'POST') {
    return new Response(null, { status: 405, headers: { Allow: 'POST' } });
  }
  const db = siteDatabases(request, env).counts;
  if (!db) return json({ error: 'Use-case storage is not configured.' }, 503);

  const origin = request.headers.get('Origin');
  if (!origin || origin !== new URL(request.url).origin) {
    return json({ error: 'This request must come from the Liberty Ascent site.' }, 403);
  }
  if (!request.headers.get('Content-Type')?.toLowerCase().startsWith('application/json')) {
    return json({ error: 'Send fixed category codes as JSON.' }, 415);
  }

  const length = Number(request.headers.get('Content-Length') ?? 0);
  if (length > 256) return json({ error: 'That request is too large.' }, 413);

  let body;
  try {
    const text = await request.text();
    if (new TextEncoder().encode(text).length > 256) return json({ error: 'That request is too large.' }, 413);
    body = JSON.parse(text);
  } catch {
    return json({ error: 'The category request could not be read.' }, 400);
  }

  const keys = ['event', 'path', 'topic', 'issue'];
  if (!body || Array.isArray(body) || Object.keys(body).length !== keys.length || keys.some((key) => !Object.hasOwn(body, key))) {
    return json({ error: 'Send only the allowed category fields.' }, 400);
  }
  if (!EVENT_TYPES.includes(body.event) || !PATHS.includes(body.path) || !TOPICS.includes(body.topic) || !ISSUES.includes(body.issue)) {
    return json({ error: 'Choose valid category codes.' }, 400);
  }

  const month = new Date().toISOString().slice(0, 7);
  await db.prepare(
    `INSERT INTO use_case_counts (month_utc, event_type, path, topic, issue, selections)
     VALUES (?, ?, ?, ?, ?, 1)
     ON CONFLICT (month_utc, event_type, path, topic, issue)
     DO UPDATE SET selections = selections + 1`,
  ).bind(month, body.event, body.path, body.topic, body.issue).run();

  return json({ ok: true });
}
