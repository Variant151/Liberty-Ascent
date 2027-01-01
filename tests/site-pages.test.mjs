import assert from 'node:assert/strict';
import { NEXT_STEPS, nextSteps } from '../shared/next-steps.mjs';
import { access, readFile } from 'node:fs/promises';
import test from 'node:test';
import { findDrops } from '../benefits/cliff-chart.mjs';
import { compareScenarios, evaluateHousehold, sweepCliffCurve } from '../benefits/ct-rules-engine.mjs';
import { raiseAdvice, recoveryPay } from '../benefits/raise-advice.mjs';
import { savedDate } from '../benefits/resume-link.mjs';
import { countText, visibleCount } from '../shared/list-view.mjs';
import { PAGES, applyChrome } from '../scripts/sync-chrome.mjs';
import { emptyToolkit } from '../toolkit/facts.mjs';
import { toText } from '../toolkit/render.mjs';
import { buildDocument, findTool, hoursTotal } from '../toolkit/tools.mjs';

const root = new URL('../', import.meta.url);
const read = async name => (await readFile(new URL(name, root), 'utf8')).replaceAll('\r\n', '\n');
const pages = Object.fromEntries(await Promise.all(Object.keys(PAGES).map(async name => [name, await read(name)])));

test('every page has the current menu and footer', () => {
  for (const [name, html] of Object.entries(pages)) {
    assert.equal(applyChrome(html, name), html, `${name} is out of date. Run "npm run sync:chrome".`);
  }
});

test('links and files inside the site exist', async () => {
  for (const [name, html] of Object.entries(pages)) {
    const targets = [...html.matchAll(/(?:href|src)="([^"]+)"/g)].map(match => match[1].replaceAll('&amp;', '&'));
    for (const target of targets) {
      if (/^(https?:|tel:|mailto:|data:)/.test(target)) continue;
      const url = new URL(target, `https://site.test/${name}`);
      const file = url.pathname.slice(1) || 'index.html';
      await assert.doesNotReject(access(new URL(file, root)), `${name} links to ${target}`);
      const id = url.hash.slice(1);
      // app.js turns the first two into views, and the screener reads need=.
      if (!id || ['needs-from-benefits', 'notice-from-benefits'].includes(id) || id.startsWith('need=')) continue;
      if (file === 'toolkit.html' && id.startsWith('tool=')) {
        assert.ok(findTool(id.slice(5)), `${name} links to missing ${target}`);
        continue;
      }
      const html = pages[file] ?? await read(file);
      assert.ok(html.includes(`id="${id}"`), `${name} links to missing ${target}`);
    }
  }
});

test('pages load nothing from other sites', () => {
  for (const [name, html] of Object.entries(pages)) {
    assert.doesNotMatch(html, /<(?:script|img|link)[^>]+(?:src|href)="https?:/, name);
  }
});

test('every page allows only its own scripts and links to the privacy page', async () => {
  for (const [name, html] of Object.entries({ ...pages, 'beta-notice.html': await read('beta-notice.html') })) {
    const policy = html.match(/<meta http-equiv="Content-Security-Policy" content="([^"]+)"/)?.[1];
    assert.ok(policy?.startsWith("default-src 'none'"), `${name} has no security policy`);
    assert.doesNotMatch(policy, /script-src(?! 'self';)/, name);
    if (name !== 'beta-notice.html') assert.match(html, /href="\/?privacy\.html">Privacy and terms</, name);
  }
});

const family = {
  annual_gross_income: 38000, adults: 1, children_infant_toddler: 1, children_school_age: 1, town: 'hartford', region: 'north_central',
  monthly_rent_mortgage: 1550, utility_type: 'heat_cool', uses_childcare: true,
};

test('a raise that costs more than it brings names the pay where it recovers', () => {
  const comparison = compareScenarios(family, 54000);
  assert.ok(comparison.is_benefits_cliff);
  const pay = recoveryPay(family, comparison);
  const left = amount => evaluateHousehold({ ...family, annual_gross_income: amount }).net_resources_annual;
  assert.ok(pay > 54000 && left(pay) >= left(38000) && left(pay - 500) < left(38000));
  const advice = raiseAdvice(family, comparison);
  assert.equal(advice.tone, 'warning');
  assert.ok(advice.text.includes(`$${pay.toLocaleString('en-US')} a year`));
});

test('advice fits raises, pay cuts and no change', () => {
  const single = { ...family, children_infant_toddler: 0, children_school_age: 0, uses_childcare: false, annual_gross_income: 90000 };
  assert.match(raiseAdvice(single, compareScenarios(single, 100000)).title, /a year ahead/);
  assert.match(raiseAdvice(single, compareScenarios(single, 80000)).title, /a year less/);
  assert.match(raiseAdvice(family, compareScenarios(family, 38000)).title, /different pay/);
  assert.equal(recoveryPay(single, compareScenarios(single, 100000)), null);
});

test('the chart marks real drops and names a benefit', () => {
  const drops = findDrops(sweepCliffCurve(family, 0, 110000, 1000));
  assert.ok(drops.some(({ label }) => label === 'Care 4 Kids'));
  assert.ok(drops.every(({ loss }) => loss >= 600));
});

test('the home page offers a saved screener only while it is current', () => {
  const day = 86400000;
  const now = Date.UTC(2026, 11, 25);
  const saved = (days, version = 1) => JSON.stringify({ version, savedAt: now - days * day });
  assert.equal(savedDate(saved(3), now).getTime(), now - 3 * day);
  for (const text of [null, '', '{', 'null', '{}', saved(15), saved(3, 2)]) assert.equal(savedDate(text, now), undefined);
});

test('the application tracker starts with likely programs and keeps edits', () => {
  const toolkit = { ...emptyToolkit(), facts: { programs: ['snap', 'wic'] } };
  const tracker = findTool('application-tracker');
  assert.match(toText(buildDocument(tracker, toolkit)), /SNAP: Not started\nWIC: Not started/);
  toolkit.tools = { 'application-tracker': { applications: [{ program: 'SNAP', status: 'sent', applied: 'January 5', number: 'A1' }] } };
  const text = toText(buildDocument(tracker, toolkit));
  assert.match(text, /SNAP: Sent, January 5, A1/);
  assert.doesNotMatch(text, /WIC: Not started/);
});

test('the hours log adds hours and suggests itself only where it could apply', () => {
  assert.equal(hoursTotal([{ hours: '7.5' }, { hours: '12' }, { hours: 'a few' }, {}]), 19.5);
  const log = findTool('hours-log');
  const toolkit = { ...emptyToolkit(), tools: { 'hours-log': { hours: [{ date: 'Week 1', hours: '19.5' }] } } };
  assert.match(toText(buildDocument(log, toolkit)), /60\.5 more hours would bring this month to 80/);
  assert.ok(log.suggest({ programs: ['snap'], people: [{ age: '34' }] }));
  for (const age of ['Under 5', '5 to 12', '13']) assert.equal(log.suggest({ programs: ['snap'], people: [{ age }] }), '');
  assert.equal(log.suggest({ programs: ['husky'], people: [{ age: '65 or older' }] }), '');
  assert.ok(log.suggest({ programs: ['husky'], people: [{ age: '65 or older' }, { age: '18 to 64' }] }));
});

test('a blank hours log prints five empty weeks, and unused weeks drop out once one is filled', () => {
  const log = findTool('hours-log');
  const blank = toText(buildDocument(log, emptyToolkit()));
  assert.match(blank, /Week 1[^]*Week 5/);
  assert.doesNotMatch(blank, /more hours would bring|Work/);
  const field = log.fields.find(({ id }) => id === 'hours');
  const hours = [{ ...field.from()[0], place: 'Library', hours: '20' }];
  assert.deepEqual(field.nextRow(hours), { date: 'Week 2', activity: 'work', place: 'Library', hours: '' });
  hours.push({ date: 'Week 2', activity: 'work', place: '', hours: '' });
  const text = toText(buildDocument(log, { ...emptyToolkit(), tools: { 'hours-log': { hours, pay: '600' } } }));
  assert.match(text, /Week 1/);
  assert.doesNotMatch(text, /Week 2/);
  assert.match(text, /60 more hours[^]*\$580 or more/);
});

test('every page leads with the same after-screener tools', async () => {
  for (const { tool } of NEXT_STEPS) assert.ok(findTool(tool), tool);
  const home = await read('index.html');
  const section = home.slice(home.indexOf('id="after-you-apply"'), home.indexOf('id="start-here"'));
  assert.deepEqual([...section.matchAll(/#tool=([\w-]+)/g)].map(match => match[1]), NEXT_STEPS.map(step => step.tool));
  assert.deepEqual(nextSteps({}).map(step => step.tool), ['bill-check']);
  assert.equal(nextSteps({ programs: ['snap'], people: [{ age: '18 to 64' }] })[0].tool, 'hours-log');
  assert.equal(nextSteps({ programs: ['snap'], people: [{ age: 'Under 5' }] })[0].tool, 'dss-cover-sheet');
});

test('the DSS cover sheet never assumes HUSKY papers belong at DSS', () => {
  const sheet = findTool('dss-cover-sheet');
  assert.match(sheet.warning, /Access Health CT/);
  assert.deepEqual(sheet.fields.find(field => field.id === 'programs').from({ programs: ['husky', 'snap'] }), ['snap']);
});

test('the deposit letter goes out under the new address', () => {
  const tools = { 'deposit-return': { forwarding: '2 New Street', deposit: '1500' } };
  const text = toText(buildDocument(findTool('deposit-return'), { ...emptyToolkit(), facts: { name: 'Ana', address: '1 Old Street' }, tools }));
  assert.match(text, /^Ana\n2 New Street/);
  assert.match(text, /moved out of 1 Old Street/);
  assert.match(text, /\$1,500\.00/);
});

test('long lists start short, and a button never reveals only one or two items', () => {
  assert.deepEqual([4, 6, 8, 9, 53].map(total => visibleCount(total, 6)), [4, 6, 8, 6, 6]);
  assert.equal(countText(6, 53, 'resource', 'resources'), 'Showing 6 of 53 resources');
  assert.equal(countText(1, 1, 'resource', 'resources'), '1 resource');
});

test('every audience tag in the library can be filtered or is marked general', async () => {
  const window = {};
  new Function('window', await read('resources-data.js'))(window);
  const known = [...Object.values(window.CT_RESOURCE_AUDIENCE_GROUPS).flatMap(group => group.tags), ...window.CT_RESOURCE_GENERAL_AUDIENCES];
  for (const { id, audience } of window.CT_RESOURCE_RECORDS) {
    for (const tag of audience) assert.ok(known.includes(tag), `${id}: ${tag}`);
  }
});
