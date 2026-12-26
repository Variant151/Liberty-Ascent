/** Plain-language reading of a pay change, built on the shared rules engine. */
import { usd } from '../shared/money.mjs';
import { evaluateHousehold, normalizeProfile } from './ct-rules-engine.mjs';

export const PROGRAM_LABELS = {
  husky_health: 'Health coverage', snap: 'SNAP', care4kids: 'Care 4 Kids', ceap: 'Energy assistance', wic: 'WIC', eitc: 'Tax credits',
};
const STEP = 500;
const LOOK_AHEAD = 100000;

/** The size of an amount. The words around it say which way it goes. */
export const dollars = value => usd(Math.abs(Number(value) || 0));

/**
 * The lowest yearly pay, above the pay being tested, that leaves the household
 * at least as well off as it is now. Null when there is none within reach.
 */
export function recoveryPay(profile, comparison) {
  if (!comparison.is_benefits_cliff) return null;
  const base = normalizeProfile(profile);
  const target = comparison.current.net_resources_annual;
  const start = Math.ceil((comparison.proposed.annual_gross_income + 1) / STEP) * STEP;
  for (let pay = start; pay <= start + LOOK_AHEAD; pay += STEP) {
    if (evaluateHousehold({ ...base, annual_gross_income: pay }).net_resources_annual >= target) return pay;
  }
  return null;
}

/** Benefits that move by at least $50 a year, biggest change first. */
export function changedPrograms(comparison) {
  return comparison.program_deltas
    .filter(({ delta_annual }) => Math.abs(delta_annual) >= 50)
    .sort((a, b) => Math.abs(b.delta_annual) - Math.abs(a.delta_annual))
    .map(({ key, delta_annual, proposed_annual }) => ({ label: PROGRAM_LABELS[key] ?? key, change: delta_annual, ends: proposed_annual === 0 }));
}

export function raiseAdvice(profile, comparison) {
  const { delta_gross_annual: pay, delta_net_annual: net } = comparison;
  const changes = changedPrograms(comparison);
  if (pay === 0) {
    return { tone: 'neutral', title: 'Enter a different pay to compare.', text: 'Move the second slider to test a raise, a new job or fewer hours.', changes };
  }
  if (pay < 0) {
    return net < 0
      ? { tone: 'neutral', title: `You would have about ${dollars(net)} a year less.`, text: `Your pay would drop by ${dollars(pay)}. Lower taxes and higher benefits would make up some of it.`, changes }
      : { tone: 'good', title: `You would have about ${dollars(net)} a year more.`, text: `Your pay would drop by ${dollars(pay)}, but lower taxes and higher benefits would more than make up for it.`, changes };
  }
  if (net >= 0) {
    return { tone: 'good', title: `You would come out about ${dollars(net)} a year ahead.`, text: `That is what is left of a ${dollars(pay)} raise after taxes and changes to your benefits.`, changes };
  }
  const recovery = recoveryPay(profile, comparison);
  return {
    tone: 'warning',
    title: `This raise could leave you with about ${dollars(net)} a year less.`,
    text: recovery
      ? `Your pay would go up ${dollars(pay)}, but taxes and lost benefits add up to more than that. You would be back to where you are now at about ${dollars(recovery)} a year.`
      : `Your pay would go up ${dollars(pay)}, but taxes and lost benefits add up to more than that.`,
    recovery,
    changes,
  };
}
