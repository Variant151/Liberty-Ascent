/**
 * The tools people need after the screener: proving work hours, sending papers, reporting
 * a change and checking a bill. The home page, the screener results and the letters page
 * all lead with these, in this order. `tool` is an id in toolkit/tools.mjs.
 */
export const NEXT_STEPS = [
  { tool: 'hours-log', icon: 'work', title: 'Log my work hours', text: 'Add up a month of work, school, or volunteering for the SNAP and HUSKY D rules.' },
  { tool: 'dss-cover-sheet', icon: 'notice', title: 'Send papers to DSS', text: 'Make a cover sheet with your client ID and a list of what\u2019s inside.' },
  { tool: 'change-report', icon: 'people', title: 'Report a change', text: 'Tell DSS about a new job, lost income, a move, or a change at home.' },
  { tool: 'bill-check', icon: 'tax', title: 'Check a medical bill', text: 'Look for mistakes, then dispute them with the right letter.' },
];

/** Where a tool sits in a suggested list. Everything else comes after the steps above. */
export function leadRank(id) {
  const index = NEXT_STEPS.findIndex(step => step.tool === id);
  return index < 0 ? NEXT_STEPS.length : index;
}

const usesDss = facts => [...(facts.programs ?? []), ...(facts.receiving ?? [])].some(id => ['snap', 'husky'].includes(id));
const ages = facts => (facts.people ?? []).map(({ age }) => String(age ?? ''));
const isNumber = age => /^\d+$/.test(age);
const underFourteen = age => /^(under 5|5 to 12)$/i.test(age) || (isNumber(age) && Number(age) < 14);
const outsideWorkRules = age => /^(13 to 17|65 or older)$/i.test(age) || (isNumber(age) && (Number(age) < 18 || Number(age) > 64));

/** True when someone in the home could be asked for hours. An unknown age counts as maybe. */
export function mayNeedHours(facts) {
  const known = ages(facts);
  return usesDss(facts) && !known.some(underFourteen) && !(known.length && known.every(outsideWorkRules));
}

/** The steps that fit these details, in order. */
export function nextSteps(facts) {
  const fits = { 'hours-log': mayNeedHours(facts), 'dss-cover-sheet': usesDss(facts), 'change-report': usesDss(facts) };
  return NEXT_STEPS.filter(({ tool }) => fits[tool] ?? true);
}
