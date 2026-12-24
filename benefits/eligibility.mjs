import { isConnecticutLocation } from './ct-towns.mjs';
import { householdUnits, monthlyIncome } from './household.mjs';
import { evaluateQuestionnaireState } from './profile-bridge.mjs';
import { mapProgramIdToCalcKey } from './estimates.mjs';
import { validDate } from './validation.mjs';

const reviewedOn = '2026-12-24';
const registry = [
  {
    id: 'snap', name: 'SNAP', resource: 'snap', form: 'mydss-application',
    source: 'https://portal.ct.gov/dss/snap/supplemental-nutrition-assistance-program---snap/apply',
    policySources: ['https://portal.ct.gov/dss/snap/supplemental-nutrition-assistance-program---snap/eligibility', 'https://portal.ct.gov/dss/all-programs/dss-benefits-and-hr1/hr1-for-members/hr1-work-rule-changes'],
    effectiveFrom: '2026-10-01',
    documents: 'Ask DSS about income records, housing and utility expenses, dependent care and any other deductions that may apply. Adults ages 18 to 64 who don’t live with a child under 14 may also need to show 80 hours a month of work, training or volunteering, unless they are exempt.',
    required: ['SNAP household composition', 'countable income', 'applicable deductions and exemptions'],
    topics: ['food'],
    signals: { food: 'yes', urgent: 'food', F003: 'yes', F004: 'yes', F005: 'yes', F006: 'yes', F007: 'no', F016: 'yes', EM002: 'yes' },
  },
  {
    id: 'husky', name: 'HUSKY Health', resource: 'husky', form: 'husky-application-info',
    source: 'https://portal.ct.gov/dss/home/common-elements/how-to-apply-for-services/how-to-apply-for-services',
    policySources: ['https://portal.ct.gov/husky/how-to-qualify', 'https://portal.ct.gov/dss/all-programs/dss-benefits-and-hr1/hr1-for-members/hr1-work-rule-changes'],
    documents: 'Gather income and tax household information. Ask which application and records apply to each person. Starting January 1, 2027, many adults on HUSKY D must show work, school or volunteer hours, or $580 a month in income, unless exempt, and renew every six months.',
    required: ['coverage category for each person', 'program-specific household and countable income'],
    topics: ['health'],
    signals: { coverage: 'yes', M001: 'no', M003: 'yes', M005: 'yes', M012: 'yes', M018: 'yes', M023: 'yes', M024: 'yes', EM004: 'yes' },
  },
  {
    id: 'wic', name: 'WIC', resource: 'wic',
    source: 'https://portal.ct.gov/dph/wic/how-to-apply',
    policySources: ['https://portal.ct.gov/dph/knowledge-base/articles/faq/women-infants-and-children-program'],
    documents: 'Ask your local WIC office about residence, income or current benefit records and the nutrition assessment.',
    required: ['income or qualifying benefit participation', 'nutrition assessment', 'participant category', 'confirmation of Connecticut residence'],
    topics: [],
    signals: { food: 'yes', F008: 'yes', F009: 'yes', F010: 'yes', C001: 'yes', C004: 'yes', C005: 'yes', C019: ['formula', 'both'] },
    rule: { version: 'ct-wic-partial-v1', status: 'verified', effectiveFrom: null, reviewedOn: '2026-12-24', reviewBy: '2027-03-24' },
  },
  {
    id: 'ceap', name: 'Connecticut Energy Assistance Program', resource: 'dss-energy', form: 'energy-assistance',
    source: 'https://portal.ct.gov/heatinghelp/connecticut-energy-assistance-program-ceap',
    policySources: ['https://portal.ct.gov/dss/economic-security/winter-heating-assistance/energy-assistance---winter-heating/who-is-eligible'],
    policyPeriod: '2026–2027 heating season',
    documents: 'Ask the agency about heating bills or fuel information, household income records and any other evidence it needs.',
    required: ['current heating-season requirements', 'heating responsibility', 'countable household income'],
    topics: ['utilities'],
    signals: { heat: 'yes', urgent: 'utilities', U006: 'yes', U008: 'yes', U010: 'yes', U017: 'yes', U018: 'yes', EM003: 'yes' },
  },
  {
    id: 'care4kids', name: 'Care 4 Kids', resource: 'care4kids', form: 'care4kids-application',
    source: 'https://portal.ct.gov/oec/care4kids',
    policySources: ['https://portal.ct.gov/oec/knowledge-base/articles/robin-chatbot/health-programs-overview/c4k', 'https://www.ctcare4kids.com/provider-information/status/'],
    documents: 'Gather child care provider information, work, training or school schedules, and income records. Starting January 1, 2027, you must apply online through the Parent Portal. Most new families go on an enrollment list first, with a wait of about six months as of December 2026.',
    required: ['child and provider requirements', 'qualifying activity', 'countable family income', 'current program availability'],
    topics: [],
    signals: { care: 'yes', C009: 'yes', C010: 'yes', C014: 'yes', C015: 'yes', C025: 'yes' },
  },
  {
    id: 'eitc', name: 'Federal + CT Earned Income Tax Credit (EITC)', resource: 'ct-eitc',
    source: 'https://portal.ct.gov/drs/ct---eitc/ct-eitc-information/ct-earned-income-tax-credit',
    policySources: ['https://www.irs.gov/credits-deductions/individuals/earned-income-tax-credit/earned-income-and-earned-income-tax-credit-eitc-tables'],
    effectiveFrom: '2026-01-01',
    documents: 'Bring W-2s, 1099s, Social Security cards for everyone on your return, and prior-year tax returns to a free VITA site or tax preparer.',
    required: ['earned income and AGI within Tax Year 2026 IRS limits', 'filing a federal and Connecticut income tax return'],
    topics: ['taxes'],
    signals: { work: 'yes', T001: 'yes', T018: 'yes', E001: 'employed' },
  },
];

const referralRegistry = [
  {
    id: 'housing', name: 'Connecticut rental and housing support', resource: 'judicial-housing',
    source: 'https://portal.ct.gov/doh/rental-support',
    documents: 'If you have housing or court papers, keep a copy and ask a qualified housing adviser about next steps and dates.',
    topics: ['housing'],
    signals: { urgent: 'housing', HO005: 'yes', HO008: 'yes', HO009: 'yes', HO011: 'yes', HO012: 'yes', HO017: 'yes', HO018: 'yes', HO019: 'yes', EM001: 'yes' },
  },
  {
    id: 'utility-protection', name: 'Utility bill and shutoff assistance', resource: 'pura',
    source: 'https://portal.ct.gov/pura/consumer-services/payment-assistance-programs',
    documents: 'Ask your utility about payment assistance or shutoff protections. Have your bill or notice handy when contacting the utility.',
    topics: ['utilities'],
    signals: { urgent: 'utilities', U006: 'yes', U008: 'yes', U010: 'yes', U011: 'yes', U012: 'yes', EM003: 'yes' },
  },
  {
    id: 'disability', name: 'Disability benefits and support', resource: 'ssa-disability',
    source: 'https://portal.ct.gov/ads/knowledge-base/articles/benefits-counseling/benefits-counseling/benefit-counseling-services',
    documents: 'Ask a benefits counselor about available supports and which records to prepare before applying.',
    topics: ['disability'],
    signals: { disability: 'yes', E022: 'yes', D001: 'yes', D012: 'yes', D021: 'yes', D022: 'yes', D024: 'yes' },
  },
  {
    id: 'employment', name: 'Connecticut work, training and unemployment resources', resource: 'american-job-centers',
    source: 'https://portal.ct.gov/dol/divisions/job-seeker-services',
    documents: 'Have your recent employment history available when contacting the Department of Labor about unemployment or job services.',
    topics: ['work'],
    signals: { E012: 'yes', E014: 'yes', E015: 'yes', E024: 'yes', ED019: 'yes' },
  },
  {
    id: 'paid-leave', name: 'Connecticut leave programs', resource: 'ct-paid-leave', form: 'paid-leave-application',
    source: 'https://portal.ct.gov/dol/divisions/legal/connecticut-leave-programs',
    documents: 'Check which program addresses your need for wage replacement, job-protected leave or paid sick time.',
    topics: [],
    signals: { E017: 'yes', E018: 'yes', C007: 'yes', C008: 'yes' },
  },
  {
    id: 'education', name: 'Federal Student Aid',
    reviewedOn: '2026-12-03',
    source: 'https://studentaid.gov/',
    documents: 'Ask your school about financial aid. For federal loan questions, review the options in your Federal Student Aid account.',
    topics: ['education'],
    signals: { ED002: 'yes', ED010: 'yes', ED016: 'yes', T011: 'yes' },
  },
  {
    id: 'veterans', name: 'Connecticut veterans benefits assistance', resource: 'ct-veterans',
    source: 'https://portal.ct.gov/dva/advocacy-and-assistance',
    documents: 'Ask a state veterans service officer which service or discharge records are relevant for your question.',
    topics: ['veterans'],
    signals: { veteran: 'yes', V001: 'yes', V011: 'yes', V012: 'yes', V013: 'yes' },
  },
  {
    id: 'tax-help', name: 'IRS free tax preparation and counseling',
    source: 'https://www.irs.gov/individuals/free-tax-return-preparation-for-qualifying-taxpayers',
    documents: 'Check current tax preparation services and required records with the provider before visiting.',
    topics: ['taxes'],
    signals: { T018: 'yes' },
  },
  {
    id: 'debt-help', name: 'Consumer debt and collection resources',
    reviewedOn: '2026-12-03',
    source: 'https://www.consumerfinance.gov/consumer-tools/debt-collection/',
    documents: 'Keep any notices or court papers and ask a qualified adviser about the dates and options that apply.',
    topics: ['debt'],
    signals: { debt: 'yes', FI002: 'yes', FI004: 'yes', FI005: 'yes', FI006: 'yes', FI007: 'yes', FI009: 'yes', FI012: 'yes' },
  },
  {
    id: 'appeals', name: 'Connecticut DSS fair hearing information', resource: 'ct-legal-help',
    source: 'https://portal.ct.gov/dss/the-office-of-legal-counsel-regulations-and-administrative-hearings/office-of-legal-counsel-regulations-and-administrative-hearings---olcrah/requesting-a-hearing',
    documents: 'For a DSS notice, keep a copy and follow the instructions and dates printed on it. Contact the issuing agency or legal help promptly if anything is unclear.',
    topics: ['appeals'],
    signals: { notice: 'yes', G001: 'yes', G002: 'dss', G008: 'yes', G014: 'yes', G015: 'yes', G016: 'yes', G017: 'yes', G024: 'yes', G025: 'yes' },
  },
  {
    id: 'child-support', name: 'Connecticut Child Support Services', resource: 'child-support',
    source: 'https://portal.ct.gov/dss/child-support/child-support/application-for-services',
    documents: 'Ask Child Support Services about the application steps and what to prepare for your circumstances.',
    topics: [],
    signals: { C021: 'yes', C022: 'yes' },
  },
  {
    id: 'aging', name: 'Caregiver and aging support', resource: 'aging-disability',
    source: 'https://portal.ct.gov/ads/knowledge-base/articles/independent-living-services/healthy-living-services/care-for-caregivers',
    documents: 'Ask your Area Agency on Aging about respite, caregiving support and resources in your community.',
    topics: ['caregiving'],
    signals: { caregiving: 'yes', H004: 'yes', CG001: 'yes', CG010: 'yes', CG013: 'yes', CG014: 'yes', CG015: 'yes' },
  },
  {
    id: 'emergency', name: 'Immediate help through 211 Connecticut',
    source: 'https://www.211ct.org/',
    policySources: ['https://portal.ct.gov/oca/knowledge-base/articles/resources/emergency-housing-and-utility-assistance'],
    documents: 'Tell 211 the kind of help you need and your area to ask about nearby services.',
    topics: ['emergency'],
    signals: { urgent: ['food', 'housing', 'utilities'], EM001: 'yes', EM002: 'yes', EM003: 'yes', EM004: 'yes', EM005: 'yes', EM006: 'yes', EM015: 'yes', F007: 'no', HO011: 'yes', U010: 'yes', U017: 'yes' },
  },
  {
    id: 'immigration', name: 'Connecticut immigration and family resources', resource: 'ciri',
    reviewedOn: '2026-12-03',
    source: 'https://portal.ct.gov/dcf/knowledge-base/articles/supports-for-children-and-families/immigration/immigration-resources',
    documents: 'Ask a qualified legal service about any program-specific residency or immigration questions. Federal changes ended HUSKY on October 1, 2026, and SNAP earlier, for some people with lawful status, including refugees and people granted asylum.',
    topics: [],
    signals: { R008: 'yes' },
  },
  {
    id: 'school-meals', name: 'Connecticut school meals',
    source: 'https://portal.ct.gov/sde/nutrition/eligibility-for-free-and-reduced-price-meals-and-free-milk-in-school-nutrition-programs/application-forms',
    documents: 'Contact your school to learn how it provides meals and whether it asks households to apply.',
    topics: [],
    signals: { F011: 'yes', F012: 'yes' },
  },
  {
    id: 'ct-msp', name: 'Connecticut Medicare Savings Programs (QMB, SLMB, ALMB)', resource: 'ct-msp',
    source: 'https://portal.ct.gov/dss/health-and-home-care/medicare-savings-program/medicare-savings-program/eligibility',
    documents: 'No asset test in Connecticut. Bring your Medicare card and recent income statements when applying through MyDSS.',
    topics: [],
    signals: { M009: 'yes', M010: 'yes' },
  },
  {
    id: 'ct-oha', name: 'Office of the Healthcare Advocate (Insurance Denials & Medical Bills)', resource: 'ct-oha',
    source: 'https://portal.ct.gov/oha/get-help',
    documents: 'Keep your denial letter, Explanation of Benefits, and hospital bills. Call 1-866-466-4446 (External Review deadline is 120 days).',
    topics: [],
    signals: { FI004: 'yes', FI005: 'yes' },
  },
  {
    id: 'ct-right-to-counsel', name: 'Eviction Right to Counsel (EvictionHelpCT)', resource: 'ct-right-to-counsel',
    source: 'https://evictionhelpct.org/',
    documents: 'Call 1-800-559-1565 right away if you received a Notice to Quit, court summons, or subsidy termination notice.',
    topics: [],
    signals: { HO011: 'yes' },
  },
  {
    id: 'medicare', name: 'CHOICES Medicare counseling',
    source: 'https://portal.ct.gov/ads/programs-and-services/choices',
    documents: 'When contacting CHOICES, have questions about your coverage and any recent plan notices available.',
    topics: [],
    signals: { M009: 'yes', M010: 'yes' },
  },
];

const appealDestinations = {
  'access-health': {
    name: 'Access Health CT eligibility notices',
    source: 'https://help.accesshealthct.com/en_US/why-has-my-financial-help-changed',
    documents: 'Review your eligibility determination and follow the appeal instructions printed on the Access Health CT notice.',
  },
  dph: {
    name: 'Connecticut WIC fair hearings',
    source: 'https://portal.ct.gov/dph/wic/state-plan-policies---wic-106',
    documents: 'For a WIC notice, ask your local WIC office about its fair hearing process. For other DPH notices, contact the issuing office.',
  },
  dol: {
    name: 'Connecticut unemployment appeals',
    source: 'https://portal.ct.gov/dol/divisions/employment-security-appeals/filing-a-claimant-appeal-online',
    documents: 'For a Connecticut unemployment decision, follow the appeals instructions printed on the decision. For other labor notices, check with the issuing office.',
  },
  oec: {
    name: 'Care 4 Kids notices and case information',
    source: 'https://portal.ct.gov/oec/care4kids',
    documents: 'For a Care 4 Kids notice, see the instructions on your notice or contact the program. For other OEC notices, contact the issuing office.',
  },
  utility: {
    name: 'Connecticut utility complaints',
    source: 'https://portal.ct.gov/pura/consumer-services/file-a-complaint',
    documents: 'Check your notice and contact your utility first. PURA describes complaint options for utilities it regulates.',
  },
  ssa: {
    name: 'Social Security decision appeals',
    source: 'https://www.ssa.gov/apply/appeal-decision-we-made',
    documents: 'Have your Social Security decision available and follow the appeal instructions that apply to that decision.',
  },
  va: {
    name: 'VA decision reviews and appeals',
    source: 'https://www.va.gov/decision-reviews/',
    documents: 'Review your VA decision letter and ask the VA or an accredited representative which review option applies.',
  },
  irs: {
    name: 'IRS appeals information',
    source: 'https://www.irs.gov/appeals/considering-an-appeal',
    documents: 'Keep the IRS notice and refer to the instructions printed on it when asking about appeal options.',
  },
};

export const programs = registry.map(program => ({
  scope: 'CT', reviewedOn, version: 'ct-referral-v2', status: 'draft', kind: 'program', effectiveFrom: null, ...program,
}));
export const referrals = referralRegistry.map(referral => ({
  scope: 'CT', reviewedOn, version: 'ct-referral-v2', status: 'verified', kind: 'referral', effectiveFrom: null, ...referral,
}));

export function current(rule, date) {
  return rule?.status === 'verified' && validDate(date) &&
    date >= (rule.effectiveFrom || rule.reviewedOn) && date <= rule.reviewBy;
}

function requested({ topics, signals }, state) {
  if (topics.some(topic => state.topics?.includes(topic))) return true;
  return [state.answers, ...state.people].some(answers => Object.entries(signals).some(([id, expected]) =>
    Array.isArray(expected) ? expected.includes(answers[id]) : answers[id] === expected));
}

function selectedReferral(referral, state) {
  const agency = state.answers.G002;
  if (referral.id === 'appeals' && agency && !['dss', 'unknown', 'skipped'].includes(agency)) {
    return Object.hasOwn(appealDestinations, agency) ? { ...referral, ...appealDestinations[agency] } : null;
  }
  return requested(referral, state) ? referral : null;
}

function benefitsReported(state, program) {
  return (state.records?.benefit ?? [])
    .filter(({ answers }) => answers.B001 === program && Object.hasOwn(reportedStatuses, answers.B002))
    .map(({ person, answers }) => ({ person, status: reportedStatuses[answers.B002] }));
}

const reportedStatuses = {
  receiving: 'Currently receiving',
  pending: 'Application pending',
  denied: 'Application denied',
  former: 'Previously receiving',
  never: 'Never applied',
};

const ageBands = { under5: [0, 4], child: [5, 12], teen: [13, 17], adult: [18, 64], '65plus': [65, Infinity] };

function reportedAge(person) {
  const range = Object.hasOwn(ageBands, person.age) ? ageBands[person.age] : null;
  const exact = Number.isInteger(person.P005) && person.P005 >= 0 ? person.P005 : null;
  const conflict = exact !== null && range !== null && (exact < range[0] || exact > range[1]);
  return { conflict, underFive: !conflict && (exact === null ? person.age === 'under5' : exact < 5) };
}

export function assess(state, date = new Date().toISOString().slice(0, 10)) {
  const units = householdUnits(state.people);
  const ct = isConnecticutLocation(state.answers.P001 ?? state.answers.region);
  const monthly = state.people.map(person => monthlyIncome(person.income));
  const ages = state.people.map(reportedAge);
  const calcBundle = ct ? evaluateQuestionnaireState(state) : { calculation: null, comparison: null, profile: null, meta: { is_ct: false, income_reported: false } };
  const calcByKey = Object.fromEntries((calcBundle.calculation?.programs ?? []).map(pr => [pr.key, pr]));
  const rows = programs.map(program => {
    const unit = units[program.id] ?? { members: state.people.map((_, i) => i), unresolved: [] };
    const calcKey = mapProgramIdToCalcKey(program.id);
    const calcResult = calcKey ? (calcByKey[calcKey] ?? null) : null;
    const wic = program.id === 'wic';
    const checkWic = wic && ct && current(program.rule, date);
    const people = state.people.map((person, index) => ({
      index,
      ageMatch: checkWic && ages[index].underFive,
      incomeMatch: checkWic && person.wicIncomeProgram === 'yes',
      monthly: monthly[index],
    }));
    const matches = people.filter(person => person.ageMatch || person.incomeMatch);
    const wicCategory = wic && state.people.some((person, index) => ages[index].underFive || ages[index].conflict ||
      ['pregnant', 'breastfeeding', 'postpartum'].includes(person.pregnancy));
    const existing = ct ? benefitsReported(state, program.id) : [];
    const calcEligible = Boolean(calcResult && calcResult.annual_value > 0 && ['eligible', 'near_cliff', 'phase_out'].includes(calcResult.status));
    const interested = ct && (requested(program, state) || wicCategory || matches.length > 0 || existing.length > 0 || calcEligible);
    const missing = ct ? [...program.required] : ['Connecticut residence'];
    if (checkWic && people.length) {
      if (people.every(person => person.ageMatch)) missing.splice(missing.indexOf('participant category'), 1);
      if (people.every(person => person.incomeMatch)) missing.splice(missing.indexOf('income or qualifying benefit participation'), 1);
    }
    if (ct && wic) ages.forEach(({ conflict }, index) => {
      if (conflict) missing.push(`Person ${index + 1}'s age and age group differ`);
    });
    if (ct && unit.unresolved.length && ['snap', 'husky'].includes(program.id)) missing.push('which members the agency counts');
    if (ct && !wic && unit.members.some(index => monthly[index] === null)) missing.push('reported income for all members in the preliminary group');
    return {
      ...program, people, matches, missing, interested, unit, existing, calcResult,
      statusText: interested ? 'Further review' : 'Not evaluated',
    };
  });
  const routedReferrals = ct ? referrals.flatMap(referral => {
    const existing = benefitsReported(state, referral.id);
    const destination = selectedReferral(referral, state);
    if (!destination && (!existing.length || referral.id === 'appeals')) return [];
    return [{ ...(destination ?? referral), interested: true, matches: [], missing: [], existing, statusText: 'Resource referral' }];
  }) : [];
  return [...rows, ...routedReferrals].sort((a, b) => Number(b.interested) - Number(a.interested));
}
