import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { assess, current, programs, referrals } from '../benefits/eligibility.mjs';

const date = '2026-12-03';
function assessFixture(answers = {}, people = [{}], extra = {}, day = date) {
  return assess({ answers: { region: 'ct', ...answers }, people, ...extra }, day);
}
const wic = results => results.find(row => row.id === 'wic');
const byId = results => Object.fromEntries(results.map(row => [row.id, row]));
const interested = results => results.filter(row => row.interested).map(row => row.id);

test('routing triggers match the master bank answer choices', () => {
  const { questions } = JSON.parse(readFileSync(new URL('../specs/questionnaire.json', import.meta.url)));
  const bank = new Map(questions.map(question => [question.id, question]));
  for (const row of [...programs, ...referrals]) {
    for (const [id, expected] of Object.entries(row.signals)) {
      if (!/^[A-Z]+\d{3}$/.test(id)) continue;
      const options = bank.get(id)?.options ?? {};
      for (const value of [expected].flat()) assert.ok(Object.hasOwn(options, value), `${row.id} uses an unknown option for ${id}`);
    }
  }
});

test('Connecticut referrals reflect selected topics or explicit needs', () => {
  const results = assessFixture({ F007: 'no', U008: 'yes' }, [{ V001: 'yes' }], {
    topics: ['taxes', 'education'],
  });
  assert.deepEqual(interested(results), ['snap', 'ceap', 'eitc', 'utility-protection', 'education', 'veterans', 'tax-help', 'emergency']);
  assert.ok(results.filter(row => row.kind === 'referral').every(row =>
    row.statusText === 'Resource referral' && row.matches.length === 0 && row.missing.length === 0));
  assert.deepEqual(interested(assessFixture({ F007: 'unknown', U008: 'skipped' }, [{ V001: 'no' }])), []);
  assert.deepEqual(interested(assessFixture({ region: 'ri', food: 'yes', U008: 'yes' }, [{ V001: 'yes' }], { topics: ['education'] })), []);
});

test('notice resources use the reported issuing agency', () => {
  for (const [G002, source] of [
    ['ssa', 'https://www.ssa.gov/apply/appeal-decision-we-made'],
    ['dol', 'https://portal.ct.gov/dol/divisions/employment-security-appeals/filing-a-claimant-appeal-online'],
    ['access-health', 'https://help.accesshealthct.com/en_US/why-has-my-financial-help-changed'],
  ]) {
    const results = assessFixture({ notice: 'yes', G002, G008: 'yes', G007: '2026-12-31' });
    const row = byId(results).appeals;
    assert.equal(row.source, source);
    assert.doesNotMatch(JSON.stringify(row), /2026-12-31/);
  }
  assert.equal(byId(assessFixture({ notice: 'yes', G002: 'housing' })).appeals, undefined);
  const dss = byId(assessFixture({ G002: 'dss' })).appeals;
  assert.equal(dss.statusText, 'Resource referral');
  assert.match(dss.source, /requesting-a-hearing$/);
  assert.ok(byId(assessFixture({ notice: 'yes', G002: 'unknown' })).appeals);
});

test('WIC checks only unambiguous age evidence and individual participation', () => {
  const result = wic(assessFixture({}, [
    { P005: 0 },
    { P005: 4, age: 'under5' },
    { P005: 5 },
    { P005: 4, age: 'child' },
    { P005: 5, age: 'under5', wicIncomeProgram: 'yes' },
    { P005: 'unknown', age: 'under5' },
  ]));
  assert.deepEqual(result.matches.map(({ index, ageMatch, incomeMatch }) => [index, ageMatch, incomeMatch]), [
    [0, true, false], [1, true, false], [4, false, true], [5, true, false],
  ]);
  assert.ok(result.missing.includes("Person 4's age and age group differ"));
  assert.ok(result.missing.includes("Person 5's age and age group differ"));
  assert.ok(result.missing.includes('confirmation of Connecticut residence'));
  assert.equal(result.statusText, 'Further review');
});

test('WIC review dates fail closed without suppressing referrals', () => {
  const { rule } = programs.find(program => program.id === 'wic');
  for (const day of [rule.reviewedOn, rule.reviewBy]) assert.equal(current(rule, day), true);
  for (const day of ['2026-11-25', '2027-02-27', '2026-11-31', '2026-12-3', 'n/a', null]) {
    assert.equal(current(rule, day), false);
    const result = wic(assessFixture({}, [{ P005: 4 }], {}, day));
    assert.equal(result.statusText, 'Further review');
    assert.deepEqual(result.matches, []);
  }
});

test('benefit history is reported separately from findings and carries no amounts or dates', () => {
  const results = byId(assessFixture({ F001: 'yes' }, [{ age: 'under5' }, {}], {
    records: { benefit: [
      { answers: { B001: 'snap', B002: 'receiving', B003: { amount: 300, frequency: 'monthly' }, B007: '2026-12-30' } },
      { person: 0, answers: { B001: 'husky', B002: 'receiving' } },
      { person: 1, answers: { B001: 'snap', B002: 'former' } },
      { person: 0, answers: { B001: 'wic', B002: 'denied' } },
      { person: 0, answers: { B001: 'wic', B002: 'unknown' } },
    ] },
  }));
  assert.deepEqual(results.snap.existing, [
    { person: undefined, status: 'Currently receiving' }, { person: 1, status: 'Previously receiving' },
  ]);
  assert.deepEqual(results.wic.existing, [{ person: 0, status: 'Application denied' }]);
  assert.deepEqual(results.wic.matches.map(({ incomeMatch }) => incomeMatch), [false]);
  assert.equal(results.snap.statusText, 'Further review');
});
