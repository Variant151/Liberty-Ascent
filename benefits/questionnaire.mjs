const yn = { yes: 'Yes', no: 'No' };
const question = (id, label, programs, options = yn, extra = {}) => ({
  id, label, programs: programs.split(' '), options, type: 'choice', scope: 'household',
  sensitivity: 'private', when: () => true, help: 'You can skip this question.',
  ...extra,
});
const member = (id, label, programs, options, extra) =>
  question(id, label, programs, options, { scope: 'person', ...extra });
const detailed = { detailed: true };
const ct = state => state.answers.region === 'ct';

export const questions = [
  question('urgent', 'Do you need help right away?', 'snap ceap', {
    food: 'No food today', housing: 'No safe place to stay or facing eviction',
    utilities: 'Heat or utilities are off or about to be shut off',
    danger: 'Immediate danger', no: 'No immediate need',
  }),
  question('region', 'Where do you live now?', 'snap husky wic ceap care4kids', {
    ct: 'Connecticut', ma: 'Massachusetts', ri: 'Rhode Island', nh: 'New Hampshire',
    vt: 'Vermont', me: 'Maine', other: 'Somewhere else',
  }),
  question('residence', 'What is your current living arrangement?', 'snap ceap', {
    rent: 'Renting', own: 'Owning', shared: 'Staying with someone', temporary: 'Temporary housing or no fixed home',
  }, detailed),
  question('food', 'Would help buying food be useful?', 'snap wic'),
  question('coverage', 'Does anyone need health coverage?', 'husky'),
  question('heat', 'Would help with heating costs be useful?', 'ceap'),
  question('care', 'Does anyone need help paying for child care?', 'care4kids'),
  question('notice', 'Do you have a benefits notice you want help understanding?', 'snap husky wic ceap care4kids'),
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
    help: 'Some family members may be counted together regardless of shared meals.',
  }),
  member('tax', 'Do you expect to claim this person as a tax dependent?', 'husky', yn, {
    ...detailed, whenPerson: (_, index) => index > 0, when: state => state.answers.coverage !== 'no',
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
  return (!question.detailed || ['detailed', 'full', 'deep'].includes(state.mode)) && question.when(state) &&
    (question.scope !== 'person' || (state.people[index] &&
      (!question.whenPerson || question.whenPerson(state.people[index], index))));
}
