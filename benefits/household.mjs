import { known } from './validation.mjs';

const annualPeriods = { weekly: 52, biweekly: 26, semimonthly: 24, monthly: 12, yearly: 1 };

export function monthlyIncome(answer) {
  if (answer === 'none') return 0;
  if (!Array.isArray(answer) || !answer.length || answer.some(item =>
    !Number.isFinite(item?.amount) || item.amount < 0 || !Object.hasOwn(annualPeriods, item.frequency))) return null;
  return answer.reduce((total, item) => total + item.amount * annualPeriods[item.frequency], 0) / 12;
}

// These are candidate groupings for follow-up. Agencies apply exceptions and
// count income and household members differently within each program.
export function householdUnits(people) {
  const members = people.map((_, index) => index);
  const group = (key, alwaysIncludeSpouse) => ({
    members: members.filter(index => {
      const person = people[index];
      return index === 0 || person[key] === 'yes' || (alwaysIncludeSpouse && person.relationship === 'spouse');
    }),
    unresolved: members.filter(index => index > 0 && (
      !known(people[index][key]) || (key === 'meals' && people[index].meals === 'no' && ['child', 'parent'].includes(people[index].relationship))
    )),
  });
  return {
    snap: group('meals', true), husky: group('tax', true),
    wic: { members, unresolved: members.slice(1) },
    ceap: { members, unresolved: [] },
    care4kids: { members, unresolved: members.slice(1) },
  };
}
