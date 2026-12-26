import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import {
  activeState, getAnswer, initialState, recordEntries, removePerson, reviewEntries, setAnswer, steps,
} from '../benefits/state.mjs';
import { assess, programs, referrals } from '../benefits/eligibility.mjs';
import { reportRows, reportText } from '../benefits/reporting.mjs';
import { monthlyIncome } from '../benefits/household.mjs';
import { urgentReferrals } from '../benefits/urgent.mjs';
import { skipped, unknown, valid } from '../benefits/validation.mjs';
import { firstPage, locate, nextPage, pageEntries, units } from '../benefits/flow.mjs';
import { headline, householdNotes, summarize } from '../benefits/summary.mjs';
import { restore, serialize } from '../benefits/progress.mjs';
import { maxAdults } from '../benefits/ct-rules-engine.mjs';
import { evaluateQuestionnaireState, questionnaireStateToProfile } from '../benefits/profile-bridge.mjs';

const schema = JSON.parse(readFileSync(new URL('../specs/questionnaire.json', import.meta.url)));
const bank = readFileSync(new URL('../docs/MASTER_QUESTIONNAIRE.md', import.meta.url), 'utf8');
const fixture = (mode, ...topics) => ({
  ...initialState(schema), mode, topics, answers: { region: 'ct' },
});
const has = (state, id) => reviewEntries(state).some(({ question }) => question.id === id);

test('the shipped schema retains every master ID, with valid dependencies and no free text fields', () => {
  const masterIds = [...bank.matchAll(/^- ([A-Z]+\d{3}):/gm)].map(match => match[1]);
  assert.equal(masterIds.length, 386);
  const { questions, topics, repeatables } = schema;
  assert.deepEqual(masterIds.filter(id => !questions.some(question => question.id === id)), []);
  const fields = [...questions, ...repeatables.flatMap(record => record.fields.filter(field => typeof field !== 'string'))];
  const ids = new Set(fields.map(question => question.id));
  assert.equal(ids.size, fields.length);
  const scopes = new Set(['household', 'person', 'vehicle', 'incomeSource', 'benefit']);
  const types = new Set(['choice', 'multi', 'integer', 'money', 'month', 'monthOfYear', 'date', 'zip', 'moneyPeriod', 'moneyList', 'yearRange']);
  const legacy = new Set(['urgent', 'region', 'age', 'relationship', 'pregnancy', 'meals', 'tax', 'wicIncomeProgram']);
  const keys = new Set([...ids, ...legacy]);
  const programIds = new Set([...programs, ...referrals].map(program => program.id));
  for (const field of fields) {
    const { id, label, topic, scope, type, programs: tags, sensitivity, mode, validation, conditions } = field;
    assert.ok(label && sensitivity && scopes.has(scope) && types.has(type), id);
    assert.ok(['quick', 'full', 'deep'].includes(mode), id);
    assert.ok(topics.some(item => item.id === topic), id);
    assert.ok(Array.isArray(tags) && tags.every(tag => programIds.has(tag)), `${id}: ${tags}`);
    assert.ok(validation && Array.isArray(conditions), id);
    const check = condition => condition.any ? condition.any.forEach(check) : assert.ok(keys.has(condition.id), `${id} refers to ${condition.id}`);
    conditions.forEach(check);
    assert.ok(valid(field, unknown) && valid(field, skipped), id);
    assert.ok(!valid(field, null), id);
  }
  for (const record of repeatables) {
    assert.ok(scopes.has(record.scope));
    for (const field of record.fields) {
      assert.ok(typeof field !== 'string' || ids.has(field), field);
    }
  }
});

test('topics, mode, and geography gate sensitive answers in the active snapshot', () => {
  const state = fixture('deep', 'residency');
  assert.ok(has(state, 'R006'));
  assert.ok(!has(state, 'R001'));
  state.people[0].R006 = 'yes';
  assert.ok(has(state, 'R001'));
  const answer = reviewEntries(state).find(({ question }) => question.id === 'R001');
  assert.equal(setAnswer(state, answer, 'yes'), true);
  assert.equal(getAnswer(state, answer), 'yes');
  assert.equal(activeState(state).people[0].R001, 'yes');
  for (const value of ['no', skipped, unknown]) {
    state.people[0].R006 = value;
    assert.ok(!has(state, 'R001'));
    assert.equal(activeState(state).people[0].R001, undefined);
  }
  state.people[0].R006 = 'yes';
  state.mode = 'quick';
  assert.ok(!has(state, 'R001'));
  assert.deepEqual(activeState(state).topics, []);
  state.mode = 'deep';
  state.answers.region = 'ma';
  assert.ok(!has(state, 'R001'));
  assert.deepEqual(steps(state).map(entry => entry.key), ['start', 'urgent', 'region', 'notice', 'review', 'results']);
});

test('member age filters apply to child care and military history, with an exact-age fallback', () => {
  const state = fixture('full', 'household', 'family', 'veterans');
  state.people = [{ P005: 36 }, { age: 'under5' }, {}];
  const peopleFor = id => reviewEntries(state).filter(({ question }) => question.id === id).map(entry => entry.index);
  assert.deepEqual(peopleFor('C009'), [1, 2]);
  assert.deepEqual(peopleFor('V001'), [0, 2]);
  state.topics = ['family', 'veterans'];
  assert.deepEqual(peopleFor('C009'), [0, 1, 2]);
});

test('money is validated by type and dates are checked without inferring deadlines', () => {
  const date = { type: 'date' };
  assert.ok(valid(date, '2028-02-29'));
  for (const value of ['2026-02-29', '2026-04-31', '2026-5-01', '2026-05-01 extra']) assert.ok(!valid(date, value));
  const money = { type: 'money' };
  for (const value of [-0.01, '0', Infinity, 1.001]) assert.ok(!valid(money, value));
  assert.ok(valid(money, 0));
  assert.ok(valid(money, 0.01));
  assert.ok(valid({ type: 'zip' }, '06101'));
  assert.ok(!valid({ type: 'zip' }, 6101));
  assert.ok(!valid({ type: 'yearRange' }, { start: 2020, end: 2019 }));
  assert.ok(valid({ type: 'moneyPeriod', options: { quarterly: 'Quarterly' } }, { amount: 25, frequency: 'quarterly' }));
  assert.ok(!valid({
    type: 'multi', options: { employer: 'Employer', uninsured: 'Uninsured' }, validation: { exclusive: ['uninsured'] },
  }, ['employer', 'uninsured']));
});

test('source rows are member-specific, and partial or duplicated rows do not become totals', () => {
  const state = fixture('deep', 'income', 'benefits');
  state.people.push({ age: 'adult' }, { age: 'adult' });
  const sourceQuestion = recordEntries({ ...state, records: { ...state.records, incomeSource: [{ person: 0, answers: {} }] } }, 'incomeSource', 0)
    .find(({ question }) => question.id === 'IS001')?.question;
  assert.ok(sourceQuestion);
  const [source] = Object.keys(sourceQuestion.options);
  const row = (person, amount, frequency) => ({ person, answers: { IS001: source, IS002: { amount, frequency } } });
  state.records.incomeSource.push(row(0, 120, 'biweekly'), row(1, 100, 'monthly'), row(2, 25, 'weekly'));
  assert.equal(monthlyIncome(activeState(state).people[0].income), 260);
  assert.equal(monthlyIncome(activeState(state).people[1].income), 100);
  assert.equal(monthlyIncome(activeState(state).people[2].income), 25 * 52 / 12);
  for (const context of ['variable', 'starting', 'ended', 'one-time']) {
    state.records.incomeSource[0].answers.IS003 = context;
    assert.equal(monthlyIncome(activeState(state).people[0].income), null);
  }
  state.records.incomeSource[0].answers.IS003 = 'regular';
  state.people[0].I028 = 'yes';
  assert.equal(monthlyIncome(activeState(state).people[0].income), null);
  delete state.people[0].I028;
  state.records.incomeSource.push(row(0, 120, 'biweekly'));
  assert.equal(monthlyIncome(activeState(state).people[0].income), null);
  state.records.incomeSource.pop();
  state.records.incomeSource.push({ person: 0, answers: { IS001: source, IS002: unknown } });
  assert.equal(monthlyIncome(activeState(state).people[0].income), null);
  removePerson(state, 1);
  assert.equal(state.records.incomeSource.length, 3);
  assert.equal(monthlyIncome(activeState(state).people[1].income), 25 * 52 / 12);
  state.topics = ['benefits'];
  assert.deepEqual(activeState(state).records.incomeSource, []);
  assert.equal(monthlyIncome(activeState(state).people[1].income), null);
  const zero = fixture('full', 'income');
  zero.people[0].I028 = 'yes';
  assert.equal(monthlyIncome(activeState(zero).people[0].income), 0);
});

test('urgent help appears from a draft answer without committing the answer', () => {
  const state = fixture('full', 'emergency');
  const entry = steps(state).find(item => item.key === 'EM001');
  assert.ok(entry);
  assert.ok(urgentReferrals(state, entry, 'yes').some(item => item.url === 'tel:211'));
  assert.equal(state.answers.EM001, undefined);
  assert.deepEqual(urgentReferrals(state), []);
  setAnswer(state, entry, 'yes');
  assert.equal(urgentReferrals(state)[0].url, 'tel:211');
  const result = reportText(reportRows(assess(activeState(state))), false, false, urgentReferrals(state));
  assert.match(result, /housing help/);
  assert.doesNotMatch(result, /EM001/);
  const utilities = fixture('full', 'utilities');
  const fuel = steps(utilities).find(item => item.key === 'U017');
  assert.ok(fuel);
  assert.ok(urgentReferrals(utilities, fuel, 'yes').some(item => item.label.includes('utility')));
});

const walk = state => {
  const pages = [];
  let key = firstPage(state);
  while (key !== 'review') {
    assert.ok(pages.length < 400, 'the page order ends');
    const { unit, anchor } = locate(state, key);
    const shown = anchor === undefined ? [] : pageEntries(unit, anchor).map(entry => entry.key);
    pages.push({ key, unit, shown });
    key = nextPage(state, key, shown);
  }
  return pages;
};

test('a town unlocks the same questions as a statewide answer in every mode', () => {
  for (const mode of ['quick', 'full', 'deep']) {
    const all = schema.topics.map(topic => topic.id);
    const count = region => steps({ ...fixture(mode, ...all), answers: { region } }).length;
    assert.equal(count('hartford'), count('ct'), mode);
  }
  const state = { ...fixture('full', 'income'), answers: { region: 'new-haven' } };
  state.records.incomeSource = [{ person: 0, answers: {} }];
  assert.ok(recordEntries(state, 'incomeSource', 0).length > 0);
  state.answers.urgent = 'food';
  assert.match(urgentReferrals(state)[0].url, /ctfoodshare/);
});

test('the quick path is five pages, and paging shows every active question once', () => {
  const quick = { ...fixture('quick'), answers: { region: 'hartford' } };
  assert.deepEqual(walk(quick).map(page => page.key), ['urgent', 'region', 'needs', 'members', 'money']);
  const deep = { ...fixture('deep', ...schema.topics.map(topic => topic.id)), answers: { region: 'hartford', food: 'yes', coverage: 'yes' } };
  deep.people = [{ age: 'adult' }, { age: 'under5' }];
  const pages = walk(deep);
  const shown = pages.flatMap(page => page.shown);
  assert.equal(new Set(shown).size, shown.length);
  const expected = units(deep).filter(unit => pages.some(page => page.unit.key === unit.key && page.shown.length))
    .flatMap(unit => unit.entries.map(entry => entry.key));
  assert.deepEqual(new Set(shown), new Set(expected));
  assert.ok(pages.every(page => page.shown.length <= 5));
  const reached = new Set(units(deep).flatMap(unit => [unit.key, ...unit.entries.map(entry => entry.key)]));
  for (const { key } of steps(deep)) assert.ok(reached.has(key) || ['start', 'review', 'results'].includes(key), key);
});

test('a follow-up question joins the page that prompted it', () => {
  const state = { ...fixture('deep', 'residency'), answers: { region: 'hartford' } };
  const before = locate(state, '0:R006');
  const shown = new Set(pageEntries(before.unit, before.anchor).map(entry => entry.key));
  assert.ok(!shown.has('0:R001'));
  state.people[0].R006 = 'yes';
  const { unit, anchor } = locate(state, '0:R006');
  assert.ok(pageEntries(unit, anchor, { shown }).some(entry => entry.key === '0:R001'));
});

test('core income and housing answers feed the estimate', () => {
  const profile = (answers, people = [{ age: 'adult' }]) => questionnaireStateToProfile({ answers: { region: 'hartford', ...answers }, people }).profile;
  assert.equal(profile({ quickIncome: '25k_38k', housingCost: 1200 }).monthly_rent_mortgage, 1200);
  assert.equal(profile({ quickIncome: '25k_38k', housingCost: 1200, X001: 900 }).monthly_rent_mortgage, 900);
  assert.equal(profile({ quickIncome: '25k_38k', incomeAmount: { amount: 2500, frequency: 'monthly' } }).annual_gross_income, 30000);
  const none = evaluateQuestionnaireState({ answers: { region: 'hartford', quickIncome: 'none' }, people: [{ age: 'adult' }] });
  assert.equal(none.meta.income_reported, true);
  assert.equal(none.profile.annual_gross_income, 0);
  const couple = [{ age: 'adult', income: [{ source: 'wages', amount: 1000, frequency: 'monthly' }] }, { age: 'adult' }];
  assert.equal(profile({ quickIncome: '38k_55k' }, couple).annual_gross_income, 46000);
  couple[1].income = 'none';
  assert.equal(profile({ quickIncome: '38k_55k' }, couple).annual_gross_income, 12000);
});

test('results separate likely matches from programs that need more information', () => {
  const state = { ...fixture('quick'), answers: { region: 'hartford', food: 'yes' }, people: [{ age: 'adult' }, { age: 'under5' }] };
  const before = summarize(state);
  assert.equal(headline(before), undefined);
  assert.ok(before.groups.explore.some(row => row.id === 'snap'));
  state.answers.quickIncome = '15k_25k';
  const after = summarize(state);
  assert.ok(after.groups.matches.some(row => row.id === 'snap'));
  assert.match(headline(after).amount, /^About \$[\d,]+ a month/);
  assert.equal(after.groups.matches.find(row => row.id === 'husky').value.amount, 'Health coverage');
  state.answers.quickIncome = 'over100k';
  assert.ok(!summarize(state).groups.matches.some(row => row.id === 'snap'));
});

test('a saved place round-trips, expires, and drops anything invalid', () => {
  const state = { ...fixture('full', 'income'), answers: { region: 'hartford', food: 'yes' } };
  state.people = [{ age: 'adult' }];
  state.records.incomeSource = [{ person: 0, answers: { IS002: { amount: 100, frequency: 'weekly' } } }];
  const now = Date.now();
  const text = serialize(state, 'money', now);
  const restored = restore(text, schema, now);
  assert.equal(restored.page, 'money');
  assert.deepEqual(activeState(restored.state), activeState(state));
  assert.equal(restore(text, schema, now + 15 * 24 * 60 * 60 * 1000), undefined);
  const changed = JSON.parse(text);
  changed.answers.food = 'maybe';
  changed.people[0].age = 7;
  assert.equal(restore(JSON.stringify(changed), schema, now).state.answers.food, undefined);
  assert.equal(restore(JSON.stringify(changed), schema, now).state.people[0].age, undefined);
  for (const bad of ['', 'null', '{}', '{"version":1}']) assert.equal(restore(bad, schema, now), undefined);
});

test('every adult counts toward household size and limits', () => {
  // Same household and amounts as test_every_adult_counts in tests/test_ct_rules.py.
  const people = [{ age: 'adult' }, { age: 'adult' }, { age: '65plus' }];
  const answers = { region: 'hartford', incomeAmount: { amount: 3000, frequency: 'monthly' }, housingCost: 1500 };
  const { calculation } = evaluateQuestionnaireState({ answers, people });
  assert.equal(calculation.household_size, 3);
  assert.deepEqual(Object.fromEntries(calculation.programs.map(program => [program.key, program.annual_value])), {
    husky_health: 16200, snap: 6936, care4kids: 0, ceap: 555, wic: 0, eitc: 0,
  });
  const { profile } = questionnaireStateToProfile({ answers, people: Array(12).fill({ age: 'adult' }) });
  assert.equal(profile.adults, maxAdults);
  const calculator = readFileSync(new URL('../calculator.html', import.meta.url), 'utf8');
  assert.match(calculator, new RegExp(`<option value="${maxAdults}">${maxAdults} or more Adults</option></select>`));
});

const roommate = { age: 'adult', relationship: 'unrelated', meals: 'no', tax: 'no', ownIncome: { amount: 2500, frequency: 'monthly' } };
const shared = { region: 'hartford', incomeAmount: { amount: 48000, frequency: 'yearly' }, housingCost: 900 };
const values = ({ calculation }) => Object.fromEntries(calculation.programs.map(program => [program.key, program.annual_value]));

test('a roommate who buys food and files taxes separately is left out with their income', () => {
  // Same household and amounts as test_roommate_counts_separately in tests/test_ct_rules.py.
  const result = evaluateQuestionnaireState({ answers: shared, people: [{ age: 'adult' }, roommate] });
  const alone = evaluateQuestionnaireState({
    answers: { ...shared, incomeAmount: { amount: 18000, frequency: 'yearly' } }, people: [{ age: 'adult' }],
  });
  for (const key of ['husky_health', 'snap', 'eitc']) assert.equal(values(result)[key], values(alone)[key], key);
  assert.deepEqual(values(result), {
    husky_health: 5400, snap: 2892, care4kids: 0, ceap: 355, wic: 0, eitc: 164.93,
  });
  assert.equal(result.calculation.household_size, 2);
  assert.equal(result.meta.housemates_unsettled, false);
  assert.match(householdNotes(result)[0], /SNAP leaves out 1 adult who buys food separately/);
});

test('people the rules keep together, or whose income is unknown, stay in the estimate', () => {
  const apart = (...people) => {
    const { profile } = questionnaireStateToProfile({ answers: shared, people });
    return [profile.food_apart_adults, profile.tax_apart_adults];
  };
  const self = { age: 'adult' };
  assert.deepEqual(apart(self, roommate), [1, 1]);
  assert.deepEqual(apart(self, { ...roommate, relationship: 'spouse' }), [0, 0]);
  assert.deepEqual(apart(self, { ...roommate, relationship: 'child', P005: 20 }), [0, 1]);
  assert.deepEqual(apart(self, { ...roommate, relationship: 'child', P005: 25 }), [1, 1]);
  assert.deepEqual(apart({ age: 'teen' }, { ...roommate, relationship: 'parent' }), [0, 0]);
  assert.deepEqual(apart(self, { ...roommate, relationship: 'partner' }, { age: 'child', relationship: 'child' }), [0, 0]);
  assert.deepEqual(apart(self, { ...roommate, ownIncome: 'unknown' }), [0, 0]);
  const unsure = evaluateQuestionnaireState({ answers: shared, people: [self, { ...roommate, meals: 'unknown' }] });
  assert.equal(householdNotes(unsure).length, 2);
});

test('a roommate’s age, disability or pregnancy does not change the applicant’s own amounts', () => {
  const evaluate = extra => values(evaluateQuestionnaireState({ answers: shared, people: [{ age: 'adult' }, { ...roommate, ...extra }] }));
  const plain = evaluate({});
  for (const extra of [{ age: '65plus' }, { disability: 'yes' }, { pregnancy: 'pregnant' }]) {
    assert.equal(evaluate(extra).snap, plain.snap);
    assert.equal(evaluate(extra).husky_health, plain.husky_health);
  }
});

test('a roommate’s income alone is not treated as the household’s answer', () => {
  const { incomeAmount, ...noTotal } = shared;
  assert.equal(evaluateQuestionnaireState({ answers: noTotal, people: [{ age: 'adult' }, roommate] }).calculation, null);
});

test('Quick asks how grown housemates count on the household page, and nobody else', () => {
  const state = { ...fixture('quick'), people: [{ age: 'adult' }, { ...roommate }, { age: 'child', relationship: 'child' }, { age: 'adult', relationship: 'spouse' }] };
  const ids = index => locate(state, 'members').unit.entries.filter(entry => entry.index === index).map(({ question }) => question.id);
  assert.deepEqual(ids(1), ['age', 'relationship', 'pregnancy', 'meals', 'tax', 'ownIncome']);
  for (const index of [0, 2, 3]) assert.ok(!ids(index).some(id => ['meals', 'tax', 'ownIncome'].includes(id)));
  Object.assign(state.people[1], { meals: 'yes', tax: 'yes' });
  assert.ok(!ids(1).includes('ownIncome'));
  assert.equal(activeState(state).people[1].ownIncome, undefined);
});
