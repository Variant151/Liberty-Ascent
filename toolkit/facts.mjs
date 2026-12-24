/**
 * The prefill layer. One set of details ("facts") feeds every toolkit letter and
 * worksheet, plus the older forms on index.html.
 *
 * Everything lives in sessionStorage, so it stays in this tab and goes away when
 * the tab closes. Nothing in toolkit/ sends a visitor's details anywhere.
 */
import { CT_TOWNS } from '../benefits/ct-towns.mjs';

/** Written by the screener or calculator, read once by the toolkit, then removed. */
export const PREFILL_KEY = 'liberty_ascent_prefill_v1';
/** The toolkit's own working copy for this tab. */
export const TOOLKIT_KEY = 'liberty_ascent_toolkit_v1';

const PER_YEAR = { weekly: 52, biweekly: 26, semimonthly: 24, monthly: 12, yearly: 1 };
export const FREQUENCIES = {
  weekly: 'Weekly', biweekly: 'Every two weeks', semimonthly: 'Twice monthly',
  monthly: 'Monthly', yearly: 'Yearly', once: 'One time',
};
const INCOME_SOURCES = {
  wages: 'Employment pay', self: 'Self-employment', unemployment: 'Unemployment compensation',
  'social-security': 'Social Security retirement', ssdi: 'Social Security Disability Insurance (SSDI)',
  ssi: 'Supplemental Security Income (SSI)', retirement: 'Pension or retirement', veterans: 'Veterans benefits',
  'workers-comp': 'Workers\u2019 compensation', 'child-support': 'Child support', alimony: 'Alimony or spousal support',
  rent: 'Rental income', investments: 'Investment income', family: 'Family support',
  'cash-assistance': 'Public cash assistance', foster: 'Foster care or adoption payments',
  education: 'Education grants or stipends', gig: 'Gig or freelance work', benefits: 'Benefits or pension', support: 'Support payments',
};
const AGE_GROUPS = { under5: 'Under 5', child: '5 to 12', teen: '13 to 17', adult: '18 to 64', '65plus': '65 or older' };
const RELATIONSHIPS = {
  spouse: 'Spouse', partner: 'Unmarried partner', child: 'Child or stepchild', parent: 'Parent or stepparent',
  relative: 'Other relative', unrelated: 'Unrelated',
};
const HEAT = {
  electric: 'Electricity', gas: 'Natural gas', oil: 'Heating oil', propane: 'Propane', wood: 'Wood or pellets', kerosene: 'Kerosene',
};
const UTILITIES = {
  eversource: 'Eversource', ui: 'United Illuminating', scg: 'Southern Connecticut Gas',
  cng: 'Connecticut Natural Gas', yankee: 'Yankee Gas',
};
const LANGUAGES = {
  es: 'Spanish', pt: 'Portuguese', ht: 'Haitian Creole', fr: 'French', ar: 'Arabic',
  pl: 'Polish', zh: 'Chinese', vi: 'Vietnamese', asl: 'American Sign Language',
};
const PROBLEMS = { mold: 'Mold or dampness', pests: 'Pests', structure: 'Structural problem' };
export const PROGRAMS = { snap: 'SNAP', husky: 'HUSKY Health', ceap: 'Energy assistance (CEAP)', care4kids: 'Care 4 Kids', wic: 'WIC' };

/** Monthly household costs. `ids` are the screener questions that fill each one. */
export const EXPENSES = [
  { key: 'rent', label: 'Rent or mortgage', ids: ['X001', 'X002'] },
  { key: 'propertyTax', label: 'Property taxes', ids: ['X003'] },
  { key: 'homeInsurance', label: 'Home or renters insurance', ids: ['X004'] },
  { key: 'electric', label: 'Electricity', ids: ['X005'] },
  { key: 'heat', label: 'Heat', ids: ['X006'] },
  { key: 'water', label: 'Water and sewer', ids: ['X007'] },
  { key: 'phone', label: 'Phone', ids: ['X008'] },
  { key: 'internet', label: 'Internet', ids: ['X009'] },
  { key: 'groceries', label: 'Groceries', ids: ['X022'] },
  { key: 'childcare', label: 'Child care', ids: ['X010'] },
  { key: 'adultCare', label: 'Care for an adult', ids: ['X011'] },
  { key: 'childSupport', label: 'Child support paid', ids: ['X012'] },
  { key: 'healthInsurance', label: 'Health insurance', ids: ['X013'] },
  { key: 'medical', label: 'Medical costs you pay yourself', ids: ['X014', 'X015', 'X016', 'X017'] },
  { key: 'transport', label: 'Transportation', ids: ['X019'] },
  { key: 'vehicle', label: 'Vehicle loan or lease', ids: ['X018'] },
  { key: 'studentLoans', label: 'Student loans', ids: ['X020'] },
  { key: 'creditCards', label: 'Credit card minimums', ids: ['X021'] },
  { key: 'other', label: 'Other', ids: [] },
];

const TEXT_FACTS = [
  'name', 'address', 'phone', 'email', 'town', 'clientId', 'language',
  'landlord', 'landlordAddress', 'utilityCompany', 'heatSource', 'householdSize',
  'rentOwed', 'utilityOwed',
];
const FLAG_FACTS = [
  'behindRent', 'behindUtility', 'shutoffNotice', 'powerDependent', 'hospitalBill', 'unsafeHome',
  'needsAccommodation', 'usesChildcare', 'selfEmployed', 'noIncome', 'evictionPapers', 'dssNotice', 'rents',
];
const LIST_FACTS = ['programs', 'receiving', 'homeProblems'];
const ROW_FACTS = { people: ['label', 'age', 'relationship'], incomes: ['who', 'source', 'amount', 'frequency'] };

const present = value => value != null && value !== '' && value !== 'unknown' && value !== 'skipped';
const isObject = value => value != null && typeof value === 'object' && !Array.isArray(value);
const text = (value, max = 4000) => (typeof value === 'string' || typeof value === 'number' ? String(value).slice(0, max) : '');

/** Reads "1,250.50" or "$1250" as a number. Returns null for blanks and anything unclear. */
export function toAmount(value) {
  if (typeof value === 'number') return Number.isFinite(value) && value >= 0 ? value : null;
  const clean = String(value ?? '').replace(/[$,\s]/g, '');
  return /^(\d+\.?\d*|\.\d+)$/.test(clean) ? Number(clean) : null;
}

export function monthly(amount, frequency) {
  const number = toAmount(amount);
  return number == null || !Object.hasOwn(PER_YEAR, frequency) ? null : number * PER_YEAR[frequency] / 12;
}

const plain = number => String(Math.round(number * 100) / 100);

/** Keeps only known fields with the expected types, whatever was in storage. */
export function cleanFacts(raw) {
  const facts = {};
  if (!isObject(raw)) return facts;
  for (const key of TEXT_FACTS) if (present(raw[key]) && text(raw[key])) facts[key] = text(raw[key]);
  for (const key of FLAG_FACTS) if (typeof raw[key] === 'boolean') facts[key] = raw[key];
  for (const key of LIST_FACTS) {
    if (Array.isArray(raw[key])) facts[key] = raw[key].filter(item => typeof item === 'string').slice(0, 30).map(item => item.slice(0, 100));
  }
  for (const [key, columns] of Object.entries(ROW_FACTS)) {
    if (!Array.isArray(raw[key])) continue;
    facts[key] = raw[key].filter(isObject).slice(0, 30)
      .map(row => Object.fromEntries(columns.map(column => [column, text(row[column], 200)])));
  }
  if (isObject(raw.expenses)) {
    facts.expenses = {};
    for (const { key } of EXPENSES) if (present(raw.expenses[key])) facts.expenses[key] = text(raw.expenses[key], 20);
  }
  return facts;
}

function ageLabel(person) {
  if (Number.isInteger(person.P005)) return String(person.P005);
  return AGE_GROUPS[person.age] ?? '';
}

function incomeRows(people, records) {
  const label = index => (index === 0 ? 'You' : index == null ? 'Household' : `Person ${index + 1}`);
  const rows = (records.incomeSource ?? []).flatMap(({ person, answers = {} }) => {
    const pay = answers.IS002;
    if (!present(answers.IS001) || answers.IS003 === 'ended') return [];
    return [{
      who: label(person), source: INCOME_SOURCES[answers.IS001] ?? 'Other income',
      amount: isObject(pay) && toAmount(pay.amount) != null ? plain(pay.amount) : '',
      frequency: isObject(pay) && Object.hasOwn(FREQUENCIES, pay.frequency) ? pay.frequency : 'monthly',
    }];
  });
  if (rows.length) return rows;
  return people.flatMap((person, index) => (Array.isArray(person.income) ? person.income : [])
    .filter(row => toAmount(row?.amount) != null)
    .map(row => ({
      who: label(index), source: INCOME_SOURCES[row.source] ?? 'Other income',
      amount: plain(row.amount), frequency: Object.hasOwn(FREQUENCIES, row.frequency) ? row.frequency : 'monthly',
    })));
}

/**
 * Converts the output of activeState() in benefits/state.mjs into facts.
 * Only answers the person gave are carried. Skipped and "not sure" answers are
 * left out, and income brackets are never turned into exact amounts.
 */
export function factsFromScreener(snapshot, programs = []) {
  const answers = snapshot?.answers ?? {};
  const people = Array.isArray(snapshot?.people) ? snapshot.people : [];
  const records = snapshot?.records ?? {};
  const facts = {};
  const yes = (...ids) => ids.some(id => answers[id] === 'yes');
  const anyone = (...ids) => people.some(person => ids.some(id => person[id] === 'yes'));
  const set = (key, value) => { if (present(value)) facts[key] = value; };
  const flag = (key, on) => { if (on) facts[key] = true; };

  set('town', CT_TOWNS[answers.region] ?? CT_TOWNS[answers.P004]);
  set('language', LANGUAGES[answers.P009]);
  set('heatSource', HEAT[answers.U001]);
  set('utilityCompany', UTILITIES[answers.U004] ?? UTILITIES[answers.U005]);
  set('rentOwed', toAmount(answers.HO006) == null ? '' : plain(answers.HO006));
  set('utilityOwed', toAmount(answers.U007) == null ? '' : plain(answers.U007));

  const described = people.some(person => ageLabel(person) || present(person.relationship));
  if (present(answers.H001)) facts.householdSize = String(answers.H001);
  else if (people.length > 1 || described) facts.householdSize = String(people.length);
  if (described) {
    facts.people = people.map((person, index) => ({
      label: index === 0 ? 'You' : `Person ${index + 1}`,
      age: ageLabel(person),
      relationship: index === 0 ? 'Self' : RELATIONSHIPS[person.relationship] ?? '',
    }));
  }
  const incomes = incomeRows(people, records);
  // The household total stands in only when no one listed separate sources.
  const total = answers.incomeAmount;
  if (!incomes.length && isObject(total) && toAmount(total.amount) && Object.hasOwn(FREQUENCIES, total.frequency)) {
    incomes.push({ who: 'Household', source: 'Total income before taxes', amount: plain(toAmount(total.amount)), frequency: total.frequency });
  }
  if (incomes.length) facts.incomes = incomes;

  const expenses = {};
  for (const { key, ids } of EXPENSES) {
    const amounts = ids.map(id => (isObject(answers[id])
      ? monthly(answers[id].amount, answers[id].frequency) : toAmount(answers[id]))).filter(amount => amount != null);
    if (amounts.length) expenses[key] = plain(amounts.reduce((sum, amount) => sum + amount, 0));
  }
  const housing = toAmount(answers.housingCost);
  if (housing && !expenses.rent) expenses.rent = plain(housing);
  if (Object.keys(expenses).length) facts.expenses = expenses;

  const problems = (Array.isArray(answers.HO013) ? answers.HO013 : []).map(id => PROBLEMS[id]).filter(Boolean);
  if (problems.length) facts.homeProblems = problems;
  const receiving = (records.benefit ?? []).filter(row => row.answers?.B002 === 'receiving')
    .map(row => row.answers.B001).filter(id => Object.hasOwn(PROGRAMS, id));
  if (receiving.length) facts.receiving = [...new Set(receiving)];
  const matched = programs.filter(id => Object.hasOwn(PROGRAMS, id));
  if (matched.length) facts.programs = [...new Set(matched)];

  flag('rents', answers.residence === 'rent' || ['rent', 'subsidized'].includes(answers.HO001));
  flag('behindRent', yes('HO005'));
  flag('behindUtility', yes('U006'));
  flag('shutoffNotice', yes('U008', 'U010') || answers.urgent === 'utilities');
  flag('powerDependent', yes('U011', 'U012'));
  flag('evictionPapers', yes('HO008'));
  flag('unsafeHome', yes('HO012') || problems.length > 0);
  flag('needsAccommodation', yes('HO015', 'HO016') || anyone('D024'));
  flag('hospitalBill', anyone('M015'));
  flag('usesChildcare', answers.care === 'yes' || anyone('C009', 'C010', 'C014'));
  flag('selfEmployed', people.some(person => ['self', 'both'].includes(person.E001))
    || incomes.some(row => [INCOME_SOURCES.self, INCOME_SOURCES.gig].includes(row.source)));
  flag('noIncome', people.length > 0 && people.every(person => person.income === 'none' || person.I028 === 'yes'));
  flag('dssNotice', answers.G002 === 'dss');
  return cleanFacts(facts);
}

/**
 * Converts calculator inputs. The calculator opens on an example household, so
 * its page passes only the fields the person changed (see calculatorPrefill).
 */
export function factsFromCalculator(profile = {}) {
  const facts = {};
  if (Object.hasOwn(CT_TOWNS, profile.town ?? '')) facts.town = CT_TOWNS[profile.town];
  const income = toAmount(profile.annual_gross_income);
  if (income) facts.incomes = [{ who: 'Household', source: 'Total income before taxes', amount: plain(income), frequency: 'yearly' }];
  const housing = toAmount(profile.monthly_rent_mortgage);
  if (housing) facts.expenses = { rent: plain(housing) };
  if (profile.uses_childcare === true) facts.usesChildcare = true;
  return cleanFacts(facts);
}

/** Calculator fields that may be carried over, limited to the ones the person set. */
export function calculatorPrefill(profile, changed) {
  const fields = ['town', 'annual_gross_income', 'monthly_rent_mortgage', 'uses_childcare'];
  return {
    version: 1,
    calculator: Object.fromEntries(fields.filter(field => changed.has(field)).map(field => [field, profile[field]])),
  };
}

export const emptyToolkit = () => ({ version: 1, facts: {}, origins: {}, tools: {} });

/** Reading sessionStorage can itself throw when a browser blocks site data. */
function tabStorage() {
  try {
    return globalThis.sessionStorage ?? null;
  } catch {
    return null;
  }
}

function read(storage, key) {
  try {
    const value = JSON.parse(storage.getItem(key));
    return isObject(value) ? value : null;
  } catch {
    return null;
  }
}

/**
 * Adds new facts and remembers where each came from.
 * A new screener run replaces everything the last run supplied, so answers the
 * person has since changed don't linger. Calculator figures are often "what if"
 * numbers, so they only fill blanks.
 */
export function mergeFacts(toolkit, facts, origin) {
  const next = { ...toolkit, facts: { ...toolkit.facts }, origins: { ...toolkit.origins } };
  if (origin === 'screener') {
    for (const [key, source] of Object.entries(next.origins)) {
      if (source !== 'screener') continue;
      delete next.facts[key];
      delete next.origins[key];
    }
  }
  for (const [key, value] of Object.entries(facts)) {
    if (origin === 'calculator' && Object.hasOwn(next.facts, key)) continue;
    next.facts[key] = value;
    next.origins[key] = origin;
  }
  return next;
}

/** Loads this tab's details and folds in anything the screener or calculator just handed over. */
export function loadToolkit(storage = tabStorage()) {
  let toolkit = emptyToolkit();
  const saved = read(storage, TOOLKIT_KEY);
  if (saved?.version === 1) {
    toolkit.facts = cleanFacts(saved.facts);
    if (isObject(saved.origins)) toolkit.origins = saved.origins;
    if (isObject(saved.tools)) toolkit.tools = saved.tools;
  }
  const incoming = read(storage, PREFILL_KEY);
  if (incoming?.version === 1) {
    if (isObject(incoming.snapshot)) {
      const programs = Array.isArray(incoming.programs) ? incoming.programs : [];
      toolkit = mergeFacts(toolkit, factsFromScreener(incoming.snapshot, programs), 'screener');
    }
    if (isObject(incoming.calculator)) {
      toolkit = mergeFacts(toolkit, factsFromCalculator(incoming.calculator), 'calculator');
    }
    saveToolkit(toolkit, storage);
  }
  try { storage.removeItem(PREFILL_KEY); } catch { /* Storage is off in this browser. */ }
  return toolkit;
}

/** Returns false when the browser blocks storage, so the page can say so. */
export function saveToolkit(toolkit, storage = tabStorage()) {
  try {
    storage.setItem(TOOLKIT_KEY, JSON.stringify(toolkit));
    return true;
  } catch {
    return false;
  }
}

export function clearToolkit(storage = tabStorage()) {
  try {
    storage.removeItem(TOOLKIT_KEY);
    storage.removeItem(PREFILL_KEY);
  } catch { /* Nothing was stored. */ }
}
