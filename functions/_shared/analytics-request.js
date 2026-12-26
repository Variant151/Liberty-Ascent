export function json(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
      'X-Content-Type-Options': 'nosniff',
    },
  });
}

export const REGIONS = ['eastern', 'north_central', 'northwest', 'south_central', 'southwest'];
export const MODES = ['calculator', 'quick', 'full', 'detailed', 'deep'];

/**
 * Reads a same-origin JSON object that has exactly the expected keys.
 * Returns { body } or { error: Response }.
 */
export async function readAnalyticsBody(request, keys, maxBytes) {
  const origin = request.headers.get('Origin');
  if (!origin || origin !== new URL(request.url).origin) {
    return { error: json({ error: 'This request must come from the Liberty Ascent site.' }, 403) };
  }
  if (!request.headers.get('Content-Type')?.toLowerCase().startsWith('application/json')) {
    return { error: json({ error: 'Send analytics as JSON.' }, 415) };
  }
  const tooLarge = () => ({ error: json({ error: 'That request is too large.' }, 413) });
  if (Number(request.headers.get('Content-Length') ?? 0) > maxBytes) return tooLarge();

  let body;
  try {
    const text = await request.text();
    if (new TextEncoder().encode(text).length > maxBytes) return tooLarge();
    body = JSON.parse(text);
  } catch {
    return { error: json({ error: 'The analytics request could not be read.' }, 400) };
  }
  if (!hasExactKeys(body, keys)) {
    return { error: json({ error: 'Send only the allowed analytics fields.' }, 400) };
  }
  return { body };
}

export function hasExactKeys(value, keys) {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value)
    && Object.keys(value).length === keys.length && keys.every((key) => Object.hasOwn(value, key));
}
