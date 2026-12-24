import { CT_TOWNS, isConnecticutLocation } from './ct-towns.mjs';
import { frequencies, known } from './validation.mjs';
const yn = { yes: 'Yes', no: 'No' };
const question = (id, label, programs, options = yn, extra = {}) => ({
  id, label, programs: programs.split(' '), options, type: 'choice', scope: 'household',
  sensitivity: 'private', when: () => true, help: 'You can skip this question.',
  ...extra,
});
const member = (id, label, programs, options, extra) =>
  question(id, label, programs, options, { scope: 'person', ...extra });
const detailed = { detailed: true };
/** Someone grown, other than a spouse. Programs can count this person apart from you. */
export const isHousemate = (person, index) => index > 0 && ['adult', '65plus'].includes(person.age) &&
  known(person.relationship) && person.relationship !== 'spouse';
const ct = state => isConnecticutLocation(state.answers.region);

export const questions = [
  question('urgent', 'Do you need help right away?', 'snap ceap', {
    food: 'No food today', housing: 'No safe place to stay or facing eviction',
    utilities: 'Heat or utilities are off or about to be shut off',
    danger: 'Immediate danger', no: 'No immediate need',
  }),
  question('region', 'Which Connecticut town or city do you live in?', 'snap husky wic ceap care4kids', CT_TOWNS, { help: 'Select your Connecticut town or city so we can apply accurate regional guidelines.' }),
  question('residence', 'What is your current living arrangement?', 'snap ceap', {
    rent: 'Renting', own: 'Owning', shared: 'Staying with someone', temporary: 'Temporary housing or no fixed home',
  }, detailed),
  question('food', 'Would help buying food be useful?', 'snap wic'),
  question('coverage', 'Does anyone need health coverage?', 'husky'),
  question('heat', 'Would help with heating costs be useful?', 'ceap'),
  question('care', 'Does anyone need help paying for child care?', 'care4kids'),
  question('notice', 'Do you have a benefits notice you want help understanding?', 'snap husky wic ceap care4kids'),
  question('quickIncome', 'About how much is your household’s total annual income before taxes?', 'snap husky wic ceap care4kids eitc', {
    none: 'No income right now',
    under15k: 'Under $15,000 / year',
    '15k_25k': '$15,000 – $25,000 / year',
    '25k_38k': '$25,000 – $38,000 / year',
    '38k_55k': '$38,000 – $55,000 / year',
    '55k_75k': '$55,000 – $75,000 / year',
    '75k_100k': '$75,000 – $100,000 / year',
    over100k: 'Over $100,000 / year',
  }, { when: ct, help: 'A rough range is fine. Count everyone in your home, before taxes.' }),
  question('incomeAmount', 'Know the exact household income? Add it for a closer estimate.', 'snap husky wic ceap care4kids eitc', frequencies, {
    type: 'moneyPeriod', when: state => ct(state) && state.answers.quickIncome !== 'none',
    help: 'Optional. This replaces the range above.',
  }),
  question('housingCost', 'About how much do you pay each month for rent or a mortgage?', 'snap ceap', undefined, {
    type: 'money', when: ct, help: 'Higher housing costs can raise a SNAP estimate. Enter 0 if you pay nothing.',
  }),
  question('existing', 'Does anyone already receive public benefits?', 'snap husky wic ceap care4kids', yn, detailed),
  question('expenses', 'Does your household pay for housing, utilities or dependent care?', 'snap ceap care4kids', yn, detailed),
  question('assets', 'Could you report savings if the program asks?', 'husky', yn, {
    ...detailed, when: state => state.answers.coverage === 'yes' &&
      state.people.some(person => person.age === '65plus' || person.disability === 'yes'),
    help: 'Availability of records only. Some Medicaid pathways may ask about resources.',
  }),
  question('debt', 'Would help with overdue bills or debt be useful?', 'ceap', yn, detailed),
  member('age', 'Which age group describes this person?', 'snap husky wic care4kids', {
    under5: 'Under 5', child: '5–12', teen: '13–17', adult: '18–64', '65plus': '65 or older',
  }),
  member('relationship', 'How is this person related to you?', 'snap husky care4kids', {
    spouse: 'Spouse', partner: 'Unmarried partner', child: 'Child or stepchild', parent: 'Parent or stepparent',
    relative: 'Other relative', unrelated: 'Unrelated',
  }, { whenPerson: (_, index) => index > 0 }),
  member('pregnancy', 'Is this person pregnant, breastfeeding, or recently postpartum?', 'wic husky', {
    pregnant: 'Pregnant', breastfeeding: 'Breastfeeding', postpartum: 'Recently postpartum', no: 'No',
  }, { whenPerson: person => !['under5', 'child'].includes(person.age) }),
  member('wicIncomeProgram', 'Does this person currently receive SNAP, HUSKY Medicaid, or Temporary Family Assistance?', 'wic', yn, {
    ...detailed, whenPerson: person => person.age === 'under5' ||
      ['pregnant', 'breastfeeding', 'postpartum'].includes(person.pregnancy),
    help: 'Choose yes only if this person receives one of these benefits. You can skip this question.',
  }),
  member('meals', 'Does this person usually buy and prepare food with you?', 'snap', yn, {
    ...detailed, whenPerson: (_, index) => index > 0, when: state => state.answers.food !== 'no',
    housemate: true, help: 'Choose yes for a parent and child who live together if the child is under 22. SNAP counts them together either way.',
  }),
  member('tax', 'Do you file taxes together, or does one of you claim the other as a dependent?', 'husky', yn, {
    ...detailed, whenPerson: (_, index) => index > 0, when: state => state.answers.coverage !== 'no',
    housemate: true, help: 'Health coverage and tax credits count the people on your tax return.',
  }),
  member('ownIncome', 'About how much does this person make before taxes?', 'snap husky eitc', frequencies, {
    type: 'moneyPeriod', housemate: true,
    whenPerson: (person, index) => isHousemate(person, index) && (person.meals === 'no' || person.tax === 'no'),
    help: 'We take this out of the household total where a program counts them separately. Enter 0 for no income.',
  }),
  member('work', 'Is this person working or in job training?', 'snap care4kids', yn, {
    ...detailed, whenPerson: person => !['under5', 'child'].includes(person.age),
  }),
  member('education', 'Is this person enrolled in school or college?', 'snap care4kids', yn, {
    ...detailed, whenPerson: person => !['under5', 'child'].includes(person.age),
  }),
  member('disability', 'Does this person need disability-related support?', 'husky snap care4kids', yn, detailed),
  member('caregiving', 'Does this person regularly care for someone else?', 'care4kids husky', yn, {
    ...detailed, whenPerson: person => !['under5', 'child'].includes(person.age),
  }),
  member('veteran', 'Has this person served in the military?', 'husky', yn, {
    ...detailed, whenPerson: person => ['adult', '65plus'].includes(person.age),
  }),
  member('income', 'What income does this person receive?', 'snap husky wic ceap care4kids', null, {
    ...detailed, type: 'income', when: ct, help: 'Use approximate gross amounts before deductions. Report each source once.',
  }),
];

export function active(question, state, index) {
  // These decide whose income counts, so every mode asks them about housemates.
  if (question.housemate && ct(state) && state.people[index] && isHousemate(state.people[index], index)) {
    return question.id !== 'ownIncome' || question.whenPerson(state.people[index], index);
  }
  return (!question.detailed || ['detailed', 'full', 'deep'].includes(state.mode)) && question.when(state) &&
    (question.scope !== 'person' || (state.people[index] &&
      (!question.whenPerson || question.whenPerson(state.people[index], index))));
}
