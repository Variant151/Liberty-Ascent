import assert from 'node:assert/strict';
import { test } from 'node:test';
import { assess } from '../benefits/eligibility.mjs';
import { monthlyIncome, householdUnits } from '../benefits/household.mjs';
import { activeState, entries, initialState } from '../benefits/state.mjs';
import { valid } from '../benefits/validation.mjs';
import { reportRows, reportText } from '../benefits/reporting.mjs';

const today = '2026-12-24';

test('quick mode and conditional questions omit unused sensitive answers', () => {
  const state = initialState();
  state.answers = { region: 'ct', coverage: 'yes', assets: 'yes' };
  state.people = [{ age: '65plus', income: 'none' }, { age: 'under5', pregnancy: 'pregnant' }];
  assert.equal(activeState(state).people[0].income, undefined);
  assert.equal(activeState(state).people[1].pregnancy, undefined);
  assert.ok(!entries(state, 'household').some(({ key }) => key === 'assets'));
  state.mode = 'detailed';
  assert.equal(activeState(state).people[0].income, 'none');
  assert.ok(entries(state, 'household').some(({ key }) => key === 'assets'));
  state.answers.coverage = 'no';
  assert.equal(activeState(state).answers.assets, undefined);
});

test('monthly income normalizes frequencies and preserves unknown and skipped amounts', () => {
  const state = { ...initialState(), mode: 'detailed', answers: { region: 'ct' } };
  const { question } = entries(state, 'person', 0).find(({ question }) => question.id === 'income');
  const income = [
    { source: 'wages', amount: 120, frequency: 'weekly' },
    { source: 'support', amount: 120, frequency: 'biweekly' },
    { source: 'self', amount: 120, frequency: 'semimonthly' },
    { source: 'other', amount: 120, frequency: 'monthly' },
    { source: 'benefits', amount: 120, frequency: 'yearly' },
  ];
  assert.ok(valid(question, income));
  assert.equal(monthlyIncome(income), 1150);
  assert.equal(monthlyIncome('none'), 0);
  for (const value of ['unknown', 'skipped', undefined]) assert.equal(monthlyIncome(value), null);
  for (const amount of [-1, NaN, Infinity, '12']) {
    assert.equal(valid(question, [{ ...income[0], amount }]), false);
  }
  assert.equal(valid(question, []), false);
});

test('candidate household groups are distinct and unresolved facts stay visible', () => {
  const units = householdUnits([
    { age: 'adult' },
    { relationship: 'unrelated', meals: 'yes', tax: 'no' },
    { relationship: 'child', meals: 'no', tax: 'yes' },
    { relationship: 'relative', meals: 'unknown', tax: 'skipped' },
  ]);
  assert.deepEqual(units.snap, { members: [0, 1], unresolved: [2, 3] });
  assert.deepEqual(units.husky, { members: [0, 2], unresolved: [3] });
  assert.deepEqual(units.ceap.members, [0, 1, 2, 3]);
});

test('WIC age boundary and benefit interaction apply only to the individual and to current CT rules', () => {
  const state = {
    mode: 'detailed', answers: { region: 'ct', food: 'yes' },
    people: [
      { age: 'adult' }, { age: 'under5', wicIncomeProgram: 'yes' },
      { age: 'child' }, { age: 'unknown' }, { age: 'skipped' },
    ],
  };
  const wic = (date, region = 'ct') => assess({ ...state, answers: { ...state.answers, region } }, date)
    .find(result => result.id === 'wic');
  assert.deepEqual(wic(today).matches, [{ index: 1, ageMatch: true, incomeMatch: true, monthly: null }]);
  assert.equal(wic(today).statusText, 'Further review');
  for (const date of ['2026-12-23', '2027-03-25']) assert.deepEqual(wic(date).matches, []);
  assert.equal(wic(today, 'ma').statusText, 'Not evaluated');
  assert.deepEqual(wic(today, 'ma').matches, []);
  assert.ok(assess(state, today).filter(result => result.id !== 'wic').every(result => result.matches.length === 0));
  const report = reportText(reportRows([wic(today)]), true, false);
  assert.match(report, /Person 2 meets the WIC child age criterion/);
  assert.match(report, /agencies determine eligibility/i);
});
