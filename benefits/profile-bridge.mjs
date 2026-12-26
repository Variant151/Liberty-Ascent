import { CT_TOWNS, isConnecticutLocation, townToRegion } from './ct-towns.mjs';
const QUICK_INCOME_MIDPOINTS = {
  none: 0,
  under15k: 12000,
  '15k_25k': 20000,
  '25k_38k': 32000,
  '38k_55k': 46000,
  '55k_75k': 65000,
  '75k_100k': 85000,
  over100k: 115000,
};

/**
 * Questionnaire ↔ Calculator Bridge.
 *
 * Maps the Liberty Ascent multi-mode Benefits Questionnaire state into the
 * exact HouseholdProfile model consumed by ct-rules-engine.mjs and calculator.html,
 * so both tools share the same 2026-2027 CT rules engine and produce matching
 * eligibility tiers, dollar estimates, net resources, and cliff warnings.
 */

import { monthlyIncome } from './household.mjs';
import { isHousemate } from './questionnaire.mjs';
import { evaluateHousehold, compareScenarios, normalizeProfile } from './ct-rules-engine.mjs';

export const HANDOFF_STORAGE_KEY = 'liberty_ascent_calculator_handoff_v1';

// Map Connecticut counties (P003) to CT Care 4 Kids 5 regions
const COUNTY_TO_REGION = {
  new_london: 'eastern',
  windham: 'eastern',
  tolland: 'eastern',
  hartford: 'north_central',
  litchfield: 'northwest',
  new_haven: 'south_central',
  middlesex: 'south_central',
  fairfield: 'southwest',
  eastern: 'eastern',
  north_central: 'north_central',
  northwest: 'northwest',
  south_central: 'south_central',
  southwest: 'southwest',
};

const PERIOD_TO_ANNUAL = {
  weekly: 52,
  biweekly: 26,
  semimonthly: 24,
  monthly: 12,
  yearly: 1,
  annual: 1,
};

function moneyPeriodToAnnual(val) {
  if (val == null || typeof val !== 'object') return 0;
  const amt = Number(val.amount);
  const mult = PERIOD_TO_ANNUAL[val.frequency ?? val.period];
  if (!Number.isFinite(amt) || amt < 0 || !mult) return 0;
  return amt * mult;
}

function householdAnnualIncome(answers) {
  if (answers.quickIncome === 'none') return 0;
  const { amount, frequency } = answers.incomeAmount ?? {};
  if (Number.isFinite(amount) && amount >= 0 && Object.hasOwn(PERIOD_TO_ANNUAL, frequency)) {
    return amount * PERIOD_TO_ANNUAL[frequency];
  }
  return Object.hasOwn(QUICK_INCOME_MIDPOINTS, answers.quickIncome) ? QUICK_INCOME_MIDPOINTS[answers.quickIncome] : null;
}

function extractPersonAnnualIncome(person, personIndex, records) {
  // 1. Detailed wizard person.income array (or 'none')
  const quickMonthly = monthlyIncome(person.income);
  if (quickMonthly !== null) return { known: true, annual: quickMonthly * 12 };

  // 2. Repeatable incomeSource records assigned to this person
  const recSources = (records?.incomeSource ?? []).filter((r) => r.person === personIndex);
  if (recSources.length > 0) {
    let sum = 0;
    let any = false;
    for (const r of recSources) {
      const a = r.answers || {};
      const val = moneyPeriodToAnnual({ amount: a.IS002 ?? a.amount, frequency: a.IS003 ?? a.frequency });
      if (val > 0) { sum += val; any = true; }
    }
    if (any) return { known: true, annual: sum };
  }

  // 3. Master questionnaire deep income fields
  if (person.I028 === 'yes') return { known: true, annual: 0 };
  if (Number.isFinite(Number(person.I005)) && Number(person.I005) >= 0) return { known: true, annual: Number(person.I005) };
  if (Number.isFinite(Number(person.I004)) && Number(person.I004) >= 0) return { known: true, annual: Number(person.I004) };
  if (Number.isFinite(Number(person.E005)) && Number(person.E005) >= 0) return { known: true, annual: Number(person.E005) };
  if (Number.isFinite(Number(person.I003)) && Number(person.I003) >= 0) return { known: true, annual: Number(person.I003) * 12 };
  const empAnnual = moneyPeriodToAnnual(person.I001);
  if (empAnnual > 0) return { known: true, annual: empAnnual };

  return { known: false, annual: 0 };
}

const isPregnant = person => ['pregnant', 'breastfeeding', 'postpartum'].includes(person.pregnancy) || person.C001 === 'yes';
const isMinor = person => Number.isInteger(person.P005) ? person.P005 < 18 : ['under5', 'child', 'teen'].includes(person.age);
const isElderlyOrDisabled = person => person.disability === 'yes' || person.D001 === 'yes' ||
  (Number.isInteger(person.P005) ? person.P005 >= 60 : person.age === '65plus');

/**
 * Adults the applicant said buy food (`meals`) or file taxes (`tax`) separately. Someone stays
 * in the group when the rules keep them together, or when their income isn't known: leaving
 * them out but keeping their income would understate help.
 */
function livingApart(people, answer, togetherUnder, records) {
  const isYoung = person => Number.isInteger(person.P005) && person.P005 < togetherUnder;
  return people.flatMap((person, index) => {
    if (!isHousemate(person, index) || person[answer] !== 'no') return [];
    if (person.relationship === 'child' && isYoung(person)) return [];
    if (person.relationship === 'parent' && (isYoung(people[0]) || isMinor(people[0]))) return [];
    // A shared child puts both parents in one household.
    if (person.relationship === 'partner' && people.some(isMinor)) return [];
    const itemized = extractPersonAnnualIncome(person, index, records);
    const { amount } = person.ownIncome ?? {};
    if (!itemized.known && !Number.isFinite(amount)) return [];
    return [{ index, income: itemized.known ? itemized.annual : moneyPeriodToAnnual(person.ownIncome) }];
  });
}

/**
 * Converts a Liberty Ascent questionnaire `state` into a `HouseholdProfile`
 * plus metadata describing which inputs were explicitly reported vs. defaulted.
 */
export function questionnaireStateToProfile(state) {
  const answers = state?.answers ?? {};
  const people = Array.isArray(state?.people) && state.people.length ? state.people : [{}];
  const records = state?.records ?? {};

  let adults = 0;
  let infantToddler = 0;
  let preschool = 0;
  let schoolAge = 0;
  let teen = 0;
  let pregnant = answers.H013 === 'yes';
  let elderlyOrDisabled = false;
  let hasSpouse = false;
  let incomeKnownCount = 0;
  let totalAnnualIncome = 0;
  let housemateIncomes = 0;

  people.forEach((person, idx) => {
    const exactAge = Number.isInteger(person.P005) && person.P005 >= 0 ? person.P005 : null;
    if (exactAge !== null) {
      if (exactAge <= 2) infantToddler += 1;
      else if (exactAge <= 4) preschool += 1;
      else if (exactAge <= 12) schoolAge += 1;
      else if (exactAge <= 17) teen += 1;
      else {
        adults += 1;
        if (exactAge >= 60) elderlyOrDisabled = true;
      }
    } else {
      switch (person.age) {
        case 'under5':
          infantToddler += 1;
          break;
        case 'child':
          schoolAge += 1;
          break;
        case 'teen':
          teen += 1;
          break;
        case '65plus':
          adults += 1;
          elderlyOrDisabled = true;
          break;
        default:
          adults += 1;
          break;
      }
    }

    if (person.relationship === 'spouse') hasSpouse = true;
    if (isPregnant(person)) pregnant = true;
    if (person.disability === 'yes' || person.D001 === 'yes') elderlyOrDisabled = true;

    const inc = extractPersonAnnualIncome(person, idx, records);
    if (inc.known) {
      incomeKnownCount += 1;
      totalAnnualIncome += inc.annual;
    } else if (isHousemate(person, idx) && Number.isFinite(person.ownIncome?.amount)) {
      housemateIncomes += 1;
      totalAnnualIncome += moneyPeriodToAnnual(person.ownIncome);
    }
  });

  // The household total someone gave stands in for person-level income. It also
  // sets a floor while only some adults' income has been itemized, so a partial
  // list can't make a household look poorer than it said it was.
  const household = householdAnnualIncome(answers);
  if (household !== null && incomeKnownCount + housemateIncomes < Math.max(1, adults)) {
    totalAnnualIncome = Math.max(totalAnnualIncome, household);
    incomeKnownCount = Math.max(1, incomeKnownCount);
  }
  if (incomeKnownCount === 0) {
    if (Number.isFinite(Number(answers.T007)) && Number(answers.T007) >= 0) {
      totalAnnualIncome = Number(answers.T007);
      incomeKnownCount = 1;
    } else if (Number.isFinite(Number(answers.T006)) && Number(answers.T006) >= 0) {
      totalAnnualIncome = Number(answers.T006);
      incomeKnownCount = 1;
    }
  }

  // Housing & Utilities
  const rent = Number(answers.X001);
  const mortgage = Number(answers.X002);
  let monthlyRentMortgage = 0;
  let housingReported = false;
  if (Number.isFinite(rent) && rent > 0) { monthlyRentMortgage += rent; housingReported = true; }
  if (Number.isFinite(mortgage) && mortgage > 0) { monthlyRentMortgage += mortgage; housingReported = true; }
  // The core housing question covers rent and mortgage together. The itemized
  // Expenses answers replace it when present.
  if (!housingReported && Number.isFinite(answers.housingCost) && answers.housingCost >= 0) {
    monthlyRentMortgage = answers.housingCost;
    housingReported = true;
  }
  if (!housingReported && (answers.residence === 'rent' || answers.residence === 'own' || answers.expenses === 'yes')) {
    monthlyRentMortgage = 1400; // Reasonable CT median fallback when housing expense is indicated without dollar figure
  }

  let utilityType = 'heat_cool';
  if (answers.U002 === 'yes') utilityType = 'heat_in_rent';
  else if (answers.U003 === 'no') utilityType = 'heat_in_rent';

  // Childcare & Care 4 Kids
  const hasChildcareBenefitRecord = (records.benefit ?? []).some(
    (b) => b.answers?.B001 === 'care4kids' && b.answers?.B002 === 'receiving',
  );
  const care4kidsEnrolled = hasChildcareBenefitRecord || people.some((p) => p.C014 === 'yes');
  const usesChildcare =
    answers.care === 'yes' ||
    answers.T010 === 'yes' ||
    care4kidsEnrolled ||
    people.some((p) => p.C009 === 'yes') ||
    moneyPeriodToAnnual(answers.X010) > 0;

  // Filing status
  const marriedFilingJointly =
    answers.T003 === 'married_joint' ||
    answers.T003 === 'mfj' ||
    (hasSpouse && adults >= 2);

  // Region
  const selectedTown = Object.hasOwn(CT_TOWNS, answers.region) ? answers.region : (Object.hasOwn(CT_TOWNS, answers.P004) ? answers.P004 : '');
  const rawCounty = String(answers.P003 || '').toLowerCase().replace(/\s+/g, '_');
  const region = selectedTown ? townToRegion(selectedTown) : (COUNTY_TO_REGION[rawCounty] ?? 'north_central');

  const foodApart = livingApart(people, 'meals', 22, records);
  const taxApart = livingApart(people, 'tax', 19, records);
  const without = apart => people.filter((_, index) => !apart.some(item => item.index === index));
  const incomeOf = apart => apart.reduce((sum, { income }) => sum + income, 0);

  const profile = normalizeProfile({
    annual_gross_income: totalAnnualIncome,
    adults: Math.max(1, adults),
    married_filing_jointly: marriedFilingJointly,
    children_infant_toddler: infantToddler,
    children_preschool: preschool,
    children_school_age: schoolAge,
    children_teen: teen,
    pregnant,
    elderly_or_disabled: elderlyOrDisabled,
    region,
    monthly_rent_mortgage: monthlyRentMortgage,
    utility_type: utilityType,
    care4kids_enrolled: care4kidsEnrolled,
    uses_childcare: usesChildcare,
    include_health_value_in_net: true,
    town: selectedTown || String(answers.P004 || ''),
    food_apart_adults: foodApart.length,
    food_apart_income: incomeOf(foodApart),
    food_elderly_or_disabled: foodApart.length ? without(foodApart).some(isElderlyOrDisabled) : null,
    tax_apart_adults: taxApart.length,
    tax_apart_income: incomeOf(taxApart),
    tax_pregnant: taxApart.length ? answers.H013 === 'yes' || without(taxApart).some(isPregnant) : null,
  });

  return {
    profile,
    meta: {
      is_ct: isConnecticutLocation(answers.P001 ?? answers.region),
      income_reported: incomeKnownCount > 0,
      housing_reported: housingReported,
      // Housemates still counted together, so results can say the estimate is rough.
      housemates_unsettled: people.some((person, index) => isHousemate(person, index) &&
        [['meals', foodApart], ['tax', taxApart]].some(([answer, apart]) =>
          person[answer] !== 'yes' && !apart.some(item => item.index === index))),
      mode: state?.mode || 'quick',
    },
  };
}

/**
 * Runs the unified calculator engine on a Liberty Ascent questionnaire state.
 */
export function evaluateQuestionnaireState(state) {
  const { profile, meta } = questionnaireStateToProfile(state);
  if (!meta.is_ct || !meta.income_reported) {
    return { profile, meta, calculation: null, comparison: null };
  }
  const calculation = evaluateHousehold(profile);
  const proposedIncome = Math.round(profile.annual_gross_income + 10000);
  const comparison = compareScenarios(profile, proposedIncome);
  return { profile, meta, calculation, comparison };
}

export function saveCalculatorHandoff(profile) {
  try {
    if (typeof sessionStorage !== 'undefined') {
      sessionStorage.setItem(HANDOFF_STORAGE_KEY, JSON.stringify(normalizeProfile(profile)));
    }
  } catch {
    // Ignore storage restriction in private/restricted tabs
  }
}

export function loadCalculatorHandoff() {
  try {
    if (typeof sessionStorage !== 'undefined') {
      const raw = sessionStorage.getItem(HANDOFF_STORAGE_KEY);
      if (raw) {
        sessionStorage.removeItem(HANDOFF_STORAGE_KEY);
        return normalizeProfile(JSON.parse(raw));
      }
    }
  } catch {
    // Ignore malformed handoff
  }
  return null;
}

const roundTo = (value, step) => Math.round((Number(value) || 0) / step) * step || 0;

/**
 * Build the rounded summary a visitor can choose to share. The household profile stays in the
 * browser: no name, town, rent, exact amounts, or pregnancy, disability and marital answers.
 */
export function buildAnalyticsPayload({ profile, comparison, source = 'calculator' }) {
  const { current, proposed } = comparison;
  return {
    summary: {
      source,
      policy_year: current.policy_year,
      ct_region: profile.region,
      household_size: current.household_size,
      current_income: roundTo(current.annual_gross_income, 1000),
      proposed_income: roundTo(proposed.annual_gross_income, 1000),
      fpl_pct: roundTo(current.pct_fpl, 5),
      smi_pct: roundTo(current.pct_smi, 5),
      total_benefits_annual: roundTo(current.total_benefits_annual, 500),
      current_net_resources: roundTo(current.net_resources_annual, 500),
      proposed_net_resources: roundTo(proposed.net_resources_annual, 500),
      delta_net_annual: roundTo(comparison.delta_net_annual, 500),
      // A tiny pay change can give a rate in the millions, which would swamp the averages.
      emtr_pct: Math.max(-500, Math.min(500, roundTo(comparison.effective_marginal_tax_rate_pct, 5))),
      is_benefits_cliff: comparison.is_benefits_cliff,
      programs: current.programs.map(({ key, status, annual_value: value }) => ({
        key, status, annual_value: roundTo(value, 500),
      })),
    },
  };
}
