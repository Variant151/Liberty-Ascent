import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import test from 'node:test';
import { PREFILL_KEY, TOOLKIT_KEY } from '../shared/handoff.mjs';
import {
  calculatorPrefill, clearToolkit, emptyToolkit, factsFromCalculator, factsFromScreener,
  loadToolkit, mergeFacts, monthly, saveToolkit, toAmount,
} from '../toolkit/facts.mjs';
import { EXISTING_FORMS, TOOLS, TOPICS, buildDocument, findTool } from '../toolkit/tools.mjs';
import { PROBLEMS, disputeRoute } from '../toolkit/bill-dispute.mjs';
import { checkBill } from '../toolkit/bill-check.mjs';
import { toPdf, toText, wrap } from '../toolkit/render.mjs';
import { FORM_FIELDS } from '../toolkit/prefill-forms.mjs';

const root = new URL('../', import.meta.url);
const schema = JSON.parse(await readFile(new URL('specs/questionnaire.json', root), 'utf8'));

function memoryStorage(initial = {}) {
  const values = new Map(Object.entries(initial));
  return {
    getItem: key => values.get(key) ?? null,
    setItem: (key, value) => values.set(key, value),
    removeItem: key => values.delete(key),
  };
}

const snapshot = {
  mode: 'deep',
  answers: {
    region: 'new-haven', H001: 3, P009: 'es', X001: 1450, X005: 90.5,
    X010: { amount: 100, frequency: 'weekly' }, X014: { amount: 20, frequency: 'monthly' }, X015: { amount: 120, frequency: 'yearly' },
    HO001: 'rent', HO005: 'yes', HO006: 2900, HO013: ['mold', 'other'], U001: 'gas', U004: 'ui', U007: 'skipped', U008: 'yes',
  },
  people: [{ P005: 34, E001: 'employed' }, { age: 'child', relationship: 'child' }, { age: 'unknown', M015: 'yes' }],
  topics: [],
  records: {
    incomeSource: [
      { person: 0, answers: { IS001: 'wages', IS002: { amount: 600, frequency: 'weekly' }, IS003: 'regular' } },
      { person: 0, answers: { IS001: 'self', IS002: { amount: 500, frequency: 'once' }, IS003: 'one-time' } },
      { person: 0, answers: { IS001: 'unemployment', IS002: { amount: 300, frequency: 'weekly' }, IS003: 'ended' } },
    ],
    benefit: [{ answers: { B001: 'snap', B002: 'receiving' } }, { answers: { B001: 'wic', B002: 'denied' } }],
    vehicle: [],
  },
};

test('amounts and frequencies convert without guessing', () => {
  assert.equal(toAmount('$1,250.50'), 1250.5);
  for (const value of ['', 'about 50', '-5', '1.2.3', null, NaN, 'skipped']) assert.equal(toAmount(value), null);
  assert.equal(monthly(100, 'biweekly'), 100 * 26 / 12);
  assert.equal(monthly(100, 'once'), null);
});

test('screener answers become shared details', () => {
  const facts = factsFromScreener(snapshot, ['snap', 'ceap', 'not-a-program']);
  assert.equal(facts.town, 'New Haven');
  assert.equal(facts.language, 'Spanish');
  assert.equal(facts.householdSize, '3');
  assert.equal(facts.utilityCompany, 'United Illuminating');
  assert.deepEqual(facts.expenses, { rent: '1450', electric: '90.5', childcare: '433.33', medical: '30' });
  assert.deepEqual(facts.people.map(person => person.age), ['34', '5 to 12', '']);
  assert.deepEqual(facts.incomes.map(row => [row.source, row.amount, row.frequency]), [['Employment pay', '600', 'weekly'], ['Self-employment', '500', 'once']]);
  assert.deepEqual(facts.programs, ['snap', 'ceap']);
  assert.deepEqual(facts.receiving, ['snap']);
  assert.deepEqual(facts.homeProblems, ['Mold or dampness']);
  assert.ok(facts.behindRent && facts.shutoffNotice && facts.hospitalBill && facts.unsafeHome);
  assert.equal(facts.utilityOwed, undefined, 'a skipped answer is not carried');
});

test('an income bracket or an empty screener never becomes an exact figure', () => {
  assert.deepEqual(factsFromScreener({ mode: 'quick', answers: { quickIncome: '25k_38k' }, people: [{}], records: {} }), {});
  assert.deepEqual(factsFromScreener(undefined), {});
});

test('household totals fill in only when there is no detail', () => {
  const answers = { region: 'ct', housingCost: 1200, incomeAmount: { amount: 3000, frequency: 'monthly' } };
  const facts = factsFromScreener({ answers, people: [{}], records: {} });
  assert.deepEqual(facts, {
    incomes: [{ who: 'Household', source: 'Total income before taxes', amount: '3000', frequency: 'monthly' }],
    expenses: { rent: '1200' },
  });
  const detailed = factsFromScreener({ ...snapshot, answers: { ...snapshot.answers, ...answers } });
  assert.equal(detailed.expenses.rent, '1450');
  assert.equal(detailed.incomes.length, 2);
});

test('every screener question the prefill layer reads still exists', async () => {
  const source = await readFile(new URL('toolkit/facts.mjs', root), 'utf8');
  const used = new Set(source.match(/\b(?:HO\d{3}|IS\d{3}|[A-Z]\d{3})\b/g));
  const known = new Set([...schema.questions, ...schema.repeatables.flatMap(record => record.fields)].map(field => field.id ?? field));
  assert.ok(used.size > 40);
  assert.deepEqual([...used].filter(id => !known.has(id)), []);
});

test('the calculator hands over only what the person set', () => {
  const profile = { town: 'hartford', annual_gross_income: 38000, monthly_rent_mortgage: 1550, uses_childcare: true };
  assert.deepEqual(calculatorPrefill(profile, new Set()).calculator, {});
  const facts = factsFromCalculator(calculatorPrefill(profile, new Set(['monthly_rent_mortgage'])).calculator);
  assert.deepEqual(facts, { expenses: { rent: '1550' } });
});

test('a handoff is read once, saved for the tab, and cleared on request', () => {
  const storage = memoryStorage({ [PREFILL_KEY]: JSON.stringify({ version: 1, snapshot, programs: ['snap'] }) });
  const toolkit = loadToolkit(storage);
  assert.equal(toolkit.origins.town, 'screener');
  assert.equal(storage.getItem(PREFILL_KEY), null);
  toolkit.facts.name = 'Zo\u00eb \u0141uczak';
  assert.equal(saveToolkit(toolkit, storage), true);
  assert.equal(loadToolkit(storage).facts.name, 'Zo\u00eb \u0141uczak');
  clearToolkit(storage);
  assert.equal(storage.getItem(TOOLKIT_KEY), null);
});

test('a new screener run replaces old answers but keeps what the person typed', () => {
  let toolkit = mergeFacts(emptyToolkit(), { town: 'Hartford', behindRent: true }, 'screener');
  toolkit.facts.name = 'Ana';
  toolkit = mergeFacts(toolkit, { town: 'Norwich' }, 'screener');
  assert.deepEqual(toolkit.facts, { name: 'Ana', town: 'Norwich' });
  assert.equal(mergeFacts(toolkit, { town: 'Bristol' }, 'calculator').facts.town, 'Norwich');
});

test('damaged or blocked storage opens an empty toolkit', () => {
  for (const value of ['{', '[]', 'null', '{"version":1,"facts":{"name":{"x":1},"people":"no","expenses":[1]}}']) {
    assert.deepEqual(loadToolkit(memoryStorage({ [TOOLKIT_KEY]: value })).facts, {});
  }
  const blocked = { getItem() { throw new Error(); }, setItem() { throw new Error(); }, removeItem() { throw new Error(); } };
  assert.deepEqual(loadToolkit(blocked), emptyToolkit());
  assert.equal(saveToolkit(emptyToolkit(), blocked), false);
});

test('every tool builds from nothing and from full details', () => {
  const filled = mergeFacts(emptyToolkit(), factsFromScreener(snapshot, ['snap', 'husky', 'ceap', 'care4kids', 'wic']), 'screener');
  assert.equal(new Set([...TOOLS, ...EXISTING_FORMS].map(tool => tool.id)).size, TOOLS.length + EXISTING_FORMS.length);
  for (const tool of TOOLS) {
    assert.ok(TOPICS[tool.topic]);
    assert.equal(new Set(tool.fields.map(field => field.id)).size, tool.fields.length, tool.id);
    for (const toolkit of [emptyToolkit(), filled]) {
      const doc = buildDocument(tool, toolkit);
      const text = toText(doc);
      assert.doesNotMatch(text, /undefined|NaN|null|\[object|false/, tool.id);
      assert.doesNotMatch(text + tool.summary + tool.tips.join() + (tool.warning ?? ''), /\u2014/, `${tool.id} has an em dash`);
      const sources = typeof tool.sources === 'function' ? tool.sources({}) : tool.sources;
      assert.ok(sources.length && sources.every(([label, url]) => label && url.startsWith('https://')), tool.id);
    }
  }
});

test('health details reach a letter only when the person adds them', () => {
  const toolkit = mergeFacts(emptyToolkit(), factsFromScreener({ answers: { U011: 'yes', U012: 'yes' }, people: [{ D001: 'yes', D024: 'yes' }], records: {} }), 'screener');
  const letter = () => toText(buildDocument(findTool('utility-plan'), toolkit));
  assert.doesNotMatch(letter(), /medical|health|disab/i);
  toolkit.tools['utility-plan'] = { medical: true };
  assert.match(letter(), /medical protection form/);
});

test('document checklist follows the income and heat the person reported', () => {
  const facts = { programs: ['snap', 'ceap'], heatSource: 'Heating oil', incomes: [{ source: 'Self-employment' }], selfEmployed: true };
  const text = toText(buildDocument(findTool('document-checklist'), { ...emptyToolkit(), facts }));
  assert.match(text, /profit and loss statement/);
  assert.doesNotMatch(text, /pay stubs/);
  assert.match(text, /name of your fuel vendor/);
});

test('budget totals skip one-time payments and say so', () => {
  const toolkit = { ...emptyToolkit(), facts: factsFromScreener(snapshot), tools: { 'monthly-budget': { withheld: '100', benefits: '50' } } };
  const text = toText(buildDocument(findTool('monthly-budget'), toolkit));
  assert.match(text, /Income before taxes: \$2,600\.00/);
  assert.match(text, /Left over: \$546\.17/);
  assert.match(text, /not in the monthly total/);
});

const cleanBill = {
  billCoverage: 'insured', billTotal: '300.30', billCredits: '200.10', billPaid: '20', billOwed: '80.20', billShare: '100.20',
  billLines: [
    { service: 'Office visit', date: '2026-11-03', code: '99213', charge: '200.10', received: 'yes' },
    { service: 'Blood test', date: '2026-11-03', code: '80053', charge: '100.20', received: 'yes' },
  ],
};

test('a bill that matches raises nothing', () => {
  const result = checkBill(cleanBill);
  assert.deepEqual(result.findings, []);
  assert.deepEqual(result.todo, []);
  assert.equal(result.passed.length, 5);
});

test('the bill checker finds repeats, bad math, and a gap with the insurer', () => {
  const texts = change => checkBill({ ...cleanBill, ...change }).findings.map(({ text }) => text).join('\n');
  const [visit, lab] = cleanBill.billLines;
  assert.match(texts({ billTotal: '400.50', billLines: [visit, lab, { ...lab, service: 'Lab work' }] }), /Blood test on 11\/3\/2026 is listed twice/);
  assert.doesNotMatch(texts({ billLines: [visit, lab, { ...lab, code: '80053-91' }] }), /twice/, 'a different code is a different service');
  assert.doesNotMatch(texts({ billLines: [visit, lab, { ...lab, date: '2026-11-04' }] }), /twice/);
  assert.match(texts({ billLines: [visit] }), /add up to \$200\.10, but the bill\u2019s total is \$300\.30/);
  assert.match(texts({ billOwed: '100.20' }), /\$80\.20 should be left, but the bill asks for \$100\.20/);
  assert.match(texts({ billPaid: '150' }), /\$49\.80 more than the charges/);
  assert.match(texts({ billShare: '50' }), /comes to \$100\.20\. Your insurer says your share is \$50\.00, which is \$50\.20 less/);
  assert.match(texts({ billLines: [visit, { ...lab, received: 'no' }] }), /Blood test on 11\/3\/2026 for \$100\.20 as care you didn\u2019t get/);
});

test('the estimate check follows the $400 line and only runs without insurance', () => {
  const over = (billOwed, billCoverage = 'none') => checkBill({ billCoverage, billOwed, billEstimate: '500' }).findings.map(({ text }) => text).join();
  assert.match(over('900'), /CMS has a dispute process/);
  assert.match(over('899.99'), /below the \$400/);
  assert.equal(over('500'), '');
  assert.equal(over('900', 'insured'), '');
});

test('missing or unclear amounts are left to check, never guessed', () => {
  const { findings, todo } = checkBill({ ...cleanBill, billCredits: '', billShare: 'about 50', billLines: [{ service: 'X-ray', charge: '' }] });
  assert.deepEqual(findings, []);
  assert.match(todo.join('\n'), /Add an amount for X-ray/);
  assert.equal(checkBill({ billCoverage: 'husky', billOwed: '900', billShare: '5', billEstimate: '5' }).findings.length, 0);
});

test('bill results carry into the letters and survive a reload', () => {
  const storage = memoryStorage();
  const billLines = Array.from({ length: 60 }, (_, index) => ({ ...cleanBill.billLines[0], code: String(index) }));
  saveToolkit({ ...emptyToolkit(), facts: { ...cleanBill, billLines, billProvider: 'Example Hospital', billShare: '50' } }, storage);
  const toolkit = loadToolkit(storage);
  assert.equal(toolkit.facts.billLines.length, 60);
  assert.match(toText(buildDocument(findTool('bill-dispute'), toolkit)), /Example Hospital[^]*my share is \$50\.00/);
  assert.match(toText(buildDocument(findTool('hospital-aid'), toolkit)), /Example Hospital[^]*for \$80\.20/);
  for (const tool of TOOLS) if (tool.next) assert.ok(findTool(tool.next({}).tool), tool.id);
});

test('each kind of bill dispute goes to the right place', () => {
  const write = (tools, facts = {}) => toText(buildDocument(findTool('bill-dispute'), { ...emptyToolkit(), facts, tools: { 'bill-dispute': tools } }));
  for (const problem of Object.keys(PROBLEMS)) {
    for (const billCoverage of ['', 'insured', 'medicare', 'husky', 'none']) {
      const route = disputeRoute({ problem, billCoverage });
      const text = write({ problem }, billCoverage ? { billCoverage } : {});
      assert.doesNotMatch(text + route.send.steps.join(), /undefined|null|\[object|false|\u2014|\.\./, problem);
      assert.ok(route.send.steps.length && route.sources.length);
      for (const [label, url] of [...route.send.links, ...route.sources]) assert.ok(label && url.startsWith('https://'));
    }
  }
  assert.match(write({ problem: 'denied', recipient: 'Example Plan' }), /Example Plan\nAppeals Department/);
  assert.match(write({ problem: 'denied' }, { billCoverage: 'medicare' }), /redetermination/);
  assert.match(write({ problem: 'denied' }, { billCoverage: 'husky' }), /55 Farmington Avenue[^]*asking for a hearing/);
  assert.match(write({ problem: 'final' }), /External Review/);
  assert.match(write({ problem: 'collector' }, { billOwed: '90' }), /I dispute the debt for \$90\.00/);
});

test('the dispute starts from what the bill checker found', () => {
  const letter = facts => toText(buildDocument(findTool('bill-dispute'), { ...emptyToolkit(), facts }));
  assert.match(letter({ billCoverage: 'none', billOwed: '900', billEstimate: '500' }), /good faith estimate you gave me was \$500\.00/);
  assert.match(letter({ billCoverage: 'husky', billOwed: '900' }), /I have HUSKY Health/);
  assert.match(letter({ ...cleanBill, billShare: '50' }), /I am disputing my bill for \$80\.20/);
});

test('PDF keeps accented names and long words inside the page', async () => {
  assert.deepEqual(wrap('aaaa bb', value => value.length <= 3), ['aaa', 'a', 'bb']);
  const require = createRequire(import.meta.url);
  const toolkit = mergeFacts(emptyToolkit(), factsFromScreener(snapshot, ['snap']), 'screener');
  toolkit.facts.name = 'Zo\u00eb \u0141uczak Nguy\u1ec5n';
  const tools = { PDFLib: require('../vendor/pdf-lib.min.js'), fontkit: require('../vendor/fontkit.umd.min.js'), fontBytes: await readFile(new URL('vendor/fonts/DejaVuSans.ttf', root)) };
  for (const tool of TOOLS) {
    const bytes = await toPdf(buildDocument(tool, toolkit), tools);
    assert.equal(Buffer.from(bytes.slice(0, 5)).toString(), '%PDF-');
  }
});

test('existing forms still have the fields that get prefilled', async () => {
  const html = await readFile(new URL('index.html', root), 'utf8');
  for (const selector of Object.keys(FORM_FIELDS)) assert.ok(html.includes(`id="${selector.slice(1)}"`), selector);
});
