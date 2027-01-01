import assert from 'node:assert/strict';
import { access, readFile, readdir } from 'node:fs/promises';
import test from 'node:test';
import { compareScenarios } from '../benefits/ct-rules-engine.mjs';
import { CT_TOWNS, townToRegion } from '../benefits/ct-towns.mjs';
import { loadCalculatorHandoff, saveCalculatorHandoff } from '../benefits/profile-bridge.mjs';
import { readJson } from '../functions/_shared/http.js';
import { PAGES } from '../scripts/sync-chrome.mjs';
import { DOCUMENT_CHOICES, EVENTS, INTERESTS, PROGRAM_KEYS, PROGRAM_STATUSES, REGIONS, TOOL_OPENS, USE_CASES } from '../shared/codes.mjs';
import { CALCULATOR_KEY, PAGES as TOOL_PAGES, clearTab, readTab, writeTab } from '../shared/handoff.mjs';
import { NEXT_STEPS } from '../shared/next-steps.mjs';
import { countToolLink, countToolOpen, takeCounted } from '../shared/tool-opens.mjs';
import { findTool } from '../toolkit/tools.mjs';
import { usd } from '../shared/money.mjs';

const root = new URL('../', import.meta.url);
const read = path => readFile(new URL(path, root), 'utf8');

test('every code a page sends is one the API accepts and the reports know', async () => {
  const sources = ['app.js', 'resources.js', 'forms.js', ...(await readdir(new URL('benefits/', root))).filter(name => name.endsWith('.mjs')).map(name => `benefits/${name}`)];
  const code = (await Promise.all(sources.map(read))).join('\n');
  const all = pattern => [...code.matchAll(pattern)].map(match => match[1]);
  const events = all(/eventType: '([^']+)'/g);
  const useCases = all(/LAUseCases\??\.record\(\s*'([^']+)'/g);
  assert.ok(events.length > 5 && useCases.length > 0, 'the patterns above no longer match how pages send codes');
  for (const event of events) assert.ok(EVENTS.includes(event), event);
  for (const event of useCases) assert.ok(USE_CASES.event.includes(event), event);
  const poll = [...(await read('index.html')).matchAll(/data-category="([^"]+)"/g)].map(match => match[1]);
  for (const category of INTERESTS) assert.ok(poll.includes(category), category);
  assert.deepEqual(Object.keys(DOCUMENT_CHOICES), ['method', 'file_type', 'outcome']);
});

test('the rules engine and the towns use only shared codes', () => {
  const { current } = compareScenarios({}, 50000);
  assert.deepEqual(current.programs.map(({ key }) => key).sort(), [...PROGRAM_KEYS].sort());
  for (const { status } of current.programs) assert.ok(PROGRAM_STATUSES.includes(status), status);
  assert.deepEqual([...new Set(Object.keys(CT_TOWNS).map(townToRegion))].sort(), REGIONS);
});

/** Follows scripts, styles and module imports from every page and checks that the build ships them. */
test('the build publishes every file the pages load', async () => {
  const build = await read('scripts/build.mjs');
  const shipped = [...build.matchAll(/const siteFiles = \[([^\]]+)\]/g)]
    .flatMap(([, list]) => [...list.matchAll(/'([^']+)'/g)].map(match => match[1]));
  const queue = Object.keys(PAGES);
  const seen = new Set(queue);
  while (queue.length) {
    const file = queue.shift();
    assert.ok(shipped.some(entry => file === entry || file.startsWith(`${entry}/`)), `scripts/build.mjs does not publish ${file}`);
    const text = await read(file);
    const targets = file.endsWith('.html') ? [...text.matchAll(/<(?:script|link)[^>]+(?:src|href)="([^"]+)"/g)]
      : file.endsWith('.mjs') ? [...text.matchAll(/^(?:import|export|\})[^'\n]*? from '(\.[^']+)'/gm)] : [];
    for (const [, target] of targets) {
      const next = new URL(target, `https://site.test/${file}`).pathname.slice(1);
      // The build writes this one from specs/questionnaire.json.
      if (seen.has(next) || next === 'specs/questionnaire-data.mjs') continue;
      seen.add(next);
      await assert.doesNotReject(access(new URL(next, root)), `${file} loads missing ${next}`);
      if (/\.(html|mjs)$/.test(next)) queue.push(next);
      else assert.ok(shipped.some(entry => next === entry || next.startsWith(`${entry}/`)), `scripts/build.mjs does not publish ${next}`);
    }
  }
  assert.ok(seen.has('shared/handoff.mjs') && seen.has('shared/codes.mjs'));
  for (const page of Object.values(TOOL_PAGES)) assert.ok(Object.hasOwn(PAGES, page), page);
});

test('tool opens send only a known tool, and a counted link is not counted twice', async (t) => {
  for (const id of TOOL_OPENS) assert.ok(findTool(id), id);
  for (const { tool } of NEXT_STEPS) assert.ok(TOOL_OPENS.includes(tool), tool);
  const sent = [];
  t.mock.method(globalThis, 'fetch', async (url, options) => { sent.push([url, options.body]); return new Response(null, { status: 201 }); });
  const values = new Map();
  globalThis.sessionStorage = { getItem: key => values.get(key) ?? null, setItem: (key, value) => values.set(key, value), removeItem: key => values.delete(key) };
  try {
    assert.equal(await countToolOpen('monthly-budget'), false);
    assert.equal(await countToolLink('hours-log', 'questionnaire'), true);
    assert.deepEqual(sent, [['/api/tool-opens', '{"tool":"hours-log","source":"questionnaire"}']]);
    assert.deepEqual([takeCounted(), takeCounted()], ['hours-log', undefined]);
  } finally {
    delete globalThis.sessionStorage;
  }
});

test('a handoff is read once, and blocked storage never stops a tool', () => {
  const values = new Map();
  globalThis.sessionStorage = {
    getItem: key => values.get(key) ?? null, setItem: (key, value) => values.set(key, value), removeItem: key => values.delete(key),
  };
  try {
    saveCalculatorHandoff({ annual_gross_income: 41000, town: 'hartford' });
    assert.equal(loadCalculatorHandoff().annual_gross_income, 41000);
    assert.equal(loadCalculatorHandoff(), null);
    values.set(CALCULATOR_KEY, '{broken');
    assert.equal(loadCalculatorHandoff(), null);
    assert.equal(values.size, 0);
  } finally {
    delete globalThis.sessionStorage;
  }
  const blocked = { getItem() { throw new Error('blocked'); }, setItem() { throw new Error('blocked'); }, removeItem() { throw new Error('blocked'); } };
  assert.equal(readTab('x', blocked), null);
  assert.equal(writeTab('x', {}, blocked), false);
  assert.doesNotThrow(() => clearTab(['x'], blocked));
});

test('money shows whole dollars and treats unclear values as zero', () => {
  assert.deepEqual([1250.4, '38000', 0, undefined, NaN].map(usd), ['$1,250', '$38,000', '$0', '$0', '$0']);
});

test('request checks refuse other sites, other formats, large bodies and extra fields', async () => {
  const send = (body, headers = {}) => readJson(new Request('https://site.test/api/x', {
    method: 'POST', body, headers: { Origin: 'https://site.test', 'Content-Type': 'application/json', ...headers },
  }), { maxBytes: 20, keys: ['a'] });
  assert.deepEqual(await send('{"a":1}'), { body: { a: 1 } });
  for (const [body, headers, status] of [
    ['{"a":1}', { Origin: 'https://other.test' }, 403], ['{"a":1}', { 'Content-Type': 'text/plain' }, 415],
    [`{"a":"${'x'.repeat(30)}"}`, {}, 413], ['{"a":', {}, 400], ['{"a":1,"b":2}', {}, 400], ['null', {}, 400], ['[1]', {}, 400],
  ]) assert.equal((await send(body, headers)).error?.status, status, body);
});
