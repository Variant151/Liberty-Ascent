import { householdUnits, monthlyIncome } from './household.mjs';

const reviewedOn = '2026-11-26';
const registry = [
  {
    id: 'snap', name: 'SNAP', resource: 'snap', form: 'mydss-application', need: 'food',
    source: 'https://portal.ct.gov/dss/snap/supplemental-nutrition-assistance-program---snap/apply',
    documents: 'Income records and, if requested, housing, utility or dependent care expenses.',
    required: ['household composition', 'countable income', 'applicable deductions and exemptions'],
  },
  {
    id: 'husky', name: 'HUSKY Health', resource: 'husky', form: 'husky-application-info', need: 'coverage',
    source: 'https://portal.ct.gov/dss/how-to-apply',
    documents: 'Income and tax household information. Ask which application and records apply to each person.',
    required: ['coverage category for each person', 'program-specific household and countable income'],
  },
  {
    id: 'wic', name: 'WIC', resource: 'wic', need: 'food',
    source: 'https://portal.ct.gov/DPH/WIC/How-To-Apply',
    documents: 'Ask your local WIC office about residence, income or current benefit records and the nutrition assessment.',
    required: ['income or qualifying benefit participation', 'nutrition assessment', 'participant category'],
    rule: { version: 'ct-wic-partial-v1', status: 'verified', effectiveFrom: null, reviewedOn, reviewBy: '2027-02-26' },
  },
  {
    id: 'ceap', name: 'Connecticut Energy Assistance Program', resource: 'dss-energy', form: 'energy-assistance', need: 'heat',
    source: 'https://portal.ct.gov/heatinghelp/connecticut-energy-assistance-program-ceap',
    documents: 'Heating bill or fuel information and household income records.',
    required: ['current heating season requirements', 'heating responsibility', 'countable household income'],
  },
  {
    id: 'care4kids', name: 'Care 4 Kids', resource: 'care4kids', need: 'care',
    source: 'https://portal.ct.gov/oec/care4kids',
    documents: 'Child care provider information, work or approved activity schedule, and income records.',
    required: ['child and provider requirements', 'qualifying activity', 'countable family income'],
  },
];

export const programs = registry.map(program => ({
  scope: 'CT', reviewedOn, version: 'ct-referral-v1', status: 'draft', effectiveFrom: null, ...program,
}));

export function current(rule, date) {
  return rule?.status === 'verified' && date >= (rule.effectiveFrom || rule.reviewedOn) && date <= rule.reviewBy;
}

export function assess(state, date = new Date().toISOString().slice(0, 10)) {
  const units = householdUnits(state.people);
  return programs.map(program => {
    const ct = state.answers.region === 'ct';
    const unit = units[program.id];
    const people = state.people.map((person, index) => {
      const screenWic = ct && current(program.rule, date);
      const ageMatch = screenWic && person.age === 'under5';
      const incomeMatch = screenWic && person.wicIncomeProgram === 'yes';
      return {
        index, ageMatch, incomeMatch,
        monthly: monthlyIncome(person.income),
      };
    });
    const matches = people.filter(person => person.ageMatch || person.incomeMatch);
    const interested = ct && (state.answers[program.need] === 'yes' ||
      (program.id === 'wic' && (matches.length || state.people.some(person =>
        ['pregnant', 'breastfeeding', 'postpartum'].includes(person.pregnancy)))));
    const missing = ct ? [...program.required] : ['Connecticut residence'];
    if (current(program.rule, date) && ct) {
      if (people.every(person => person.ageMatch)) missing.splice(missing.indexOf('participant category'), 1);
      if (people.every(person => person.incomeMatch)) missing.splice(missing.indexOf('income or qualifying benefit participation'), 1);
    }
    if (ct && unit.unresolved.length && ['snap', 'husky'].includes(program.id)) missing.push('which members the agency counts');
    if (ct && ['snap', 'husky', 'ceap', 'care4kids'].includes(program.id) && unit.members.some(index => people[index].monthly === null)) missing.push('reported income for all members in the preliminary group');
    return {
      ...program, people, matches, missing, interested, unit,
      statusText: interested ? 'Further review' : 'Not evaluated',
    };
  }).sort((a, b) => Number(Boolean(b.interested)) - Number(Boolean(a.interested)));
}
