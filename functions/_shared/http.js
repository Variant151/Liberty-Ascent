/** Replies and request checks shared by every endpoint in functions/api. */

export function json(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
      'X-Content-Type-Options': 'nosniff',
      'Referrer-Policy': 'no-referrer',
    },
  });
}

export function methodNotAllowed(allow) {
  return new Response(null, { status: 405, headers: { Allow: allow } });
}

export function hasExactKeys(value, keys) {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value)
    && Object.keys(value).length === keys.length && keys.every((key) => Object.hasOwn(value, key));
}

/**
 * Reads JSON sent by this site's own pages, up to a size limit. With `keys`, the body
 * must be an object with exactly those keys. `subject` names it in error messages.
 * Returns { body } or { error: Response }.
 */
export async function readJson(request, { maxBytes, keys, subject = 'request' }) {
  const fail = (message, status) => ({ error: json({ error: message }, status) });
  const origin = request.headers.get('Origin');
  if (!origin || origin !== new URL(request.url).origin) {
    return fail('This request must come from the Liberty Ascent site.', 403);
  }
  if (!request.headers.get('Content-Type')?.toLowerCase().startsWith('application/json')) {
    return fail(`Send the ${subject} as JSON.`, 415);
  }
  if (Number(request.headers.get('Content-Length') ?? 0) > maxBytes) return fail(`The ${subject} is too large.`, 413);

  let body;
  try {
    const text = await request.text();
    if (new TextEncoder().encode(text).length > maxBytes) return fail(`The ${subject} is too large.`, 413);
    body = JSON.parse(text);
  } catch {
    return fail(`The ${subject} could not be read.`, 400);
  }
  if (keys && !hasExactKeys(body, keys)) return fail(`The ${subject} has missing or unexpected fields.`, 400);
  return { body };
}
