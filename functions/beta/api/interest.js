const CATEGORIES = [
  'understand_notice',
  'find_benefits',
  'prepare_response',
  'find_help',
  'explore',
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
  const db = env.BETA_DB;
  if (!db) return json({ error: 'Beta analytics storage is not configured.' }, 503);

  if (request.method === 'GET') {
    const allTime = await db.prepare(
      'SELECT category, SUM(selections) AS selections FROM beta_interest_counts GROUP BY category',
    ).all();
    const month = new Date().toISOString().slice(0, 7);
    const thisMonth = await db.prepare(
      'SELECT category, selections FROM beta_interest_counts WHERE month_utc = ?',
    ).bind(month).all();

    const normalize = () => Object.fromEntries(CATEGORIES.map((category) => [category, 0]));
    const totals = normalize();
    const monthly = normalize();
    for (const row of allTime.results ?? []) {
      if (CATEGORIES.includes(row.category)) totals[row.category] = Number(row.selections) || 0;
    }
    for (const row of thisMonth.results ?? []) {
      if (CATEGORIES.includes(row.category)) monthly[row.category] = Number(row.selections) || 0;
    }
    return json({ source: 'beta', month, totals, monthly });
  }

  if (request.method !== 'POST') {
    return new Response(null, { status: 405, headers: { Allow: 'GET, POST' } });
  }

  const origin = request.headers.get('Origin');
  if (!origin || origin !== new URL(request.url).origin) {
    return json({ error: 'This request must come from the Liberty Ascent beta.' }, 403);
  }
  if (!request.headers.get('Content-Type')?.toLowerCase().startsWith('application/json')) {
    return json({ error: 'Send one category choice as JSON.' }, 415);
  }

  const length = Number(request.headers.get('Content-Length') ?? 0);
  if (length > 256) return json({ error: 'That submission is too large.' }, 413);

  let body;
  try {
    const text = await request.text();
    if (new TextEncoder().encode(text).length > 256) return json({ error: 'That submission is too large.' }, 413);
    body = JSON.parse(text);
  } catch {
    return json({ error: 'The category choice could not be read.' }, 400);
  }

  if (!body || Array.isArray(body) || Object.keys(body).length !== 1 || !CATEGORIES.includes(body.category)) {
    return json({ error: 'Choose one listed reason for visiting.' }, 400);
  }

  const month = new Date().toISOString().slice(0, 7);
  await db.prepare(
    `INSERT INTO beta_interest_counts (month_utc, category, selections, source)
     VALUES (?, ?, 1, 'beta')
     ON CONFLICT (month_utc, category)
     DO UPDATE SET selections = selections + 1`,
  ).bind(month, body.category).run();

  return json({ ok: true, source: 'beta', month });
}
