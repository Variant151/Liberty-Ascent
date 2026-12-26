/**
 * Endpoints that add one to a monthly total and store nothing else. `fields` lists the
 * allowed codes for each field, from shared/codes.mjs. `columns` names the few fields
 * whose column is called something else.
 */
import { json, methodNotAllowed, readJson } from './http.js';
import { siteDatabases } from './site-databases.js';

export async function countChoice({ request, env }, { table, fields, columns = {}, maxBytes }) {
  if (request.method !== 'POST') return methodNotAllowed('POST');
  const db = siteDatabases(request, env).counts;
  if (!db) return json({ error: 'Analytics storage is not configured.' }, 503);

  const names = Object.keys(fields);
  const { body, error } = await readJson(request, { maxBytes, keys: names });
  if (error) return error;
  if (!names.every((name) => fields[name].includes(body[name]))) {
    return json({ error: 'Choose one of the listed options.' }, 400);
  }

  const month = new Date().toISOString().slice(0, 7);
  // The table and column names come from this code, never from the request.
  const stored = names.map((name) => columns[name] ?? name).join(', ');
  await db.prepare(
    `INSERT INTO ${table} (month_utc, ${stored}, selections)
     VALUES (?, ${names.map(() => '?').join(', ')}, 1)
     ON CONFLICT (month_utc, ${stored})
     DO UPDATE SET selections = selections + 1`,
  ).bind(month, ...names.map((name) => body[name])).run();
  return json({ ok: true, month });
}
