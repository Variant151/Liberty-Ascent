/** Groups assessment rows into the order people should read and act on them. */
import { activeState } from './state.mjs';
import { assess } from './eligibility.mjs';
import { reportRows } from './reporting.mjs';
import { evaluateQuestionnaireState } from './profile-bridge.mjs';

const usd = amount => `$${Math.round(amount).toLocaleString('en-US')}`;
const likely = ['eligible', 'near_cliff', 'phase_out'];

const about = {
  snap: 'Monthly money for groceries, loaded onto an EBT card.',
  husky: 'Free or low-cost health coverage for adults and children.',
  wic: 'Healthy food and nutrition support during pregnancy and for children under 5.',
  ceap: 'A payment toward heating costs for the winter season.',
  care4kids: 'Help paying for child care while you work or study.',
  eitc: 'Money back when you file your taxes, if you earned income from work.',
};

/** How each program pays out, so a yearly credit is never shown as monthly cash. */
export function valueText(row) {
  const value = row.calcResult;
  if (!value || value.annual_value <= 0) return undefined;
  if (row.id === 'husky') return { amount: 'Health coverage', note: `valued near ${usd(value.annual_value)} a year` };
  if (row.id === 'ceap') return { amount: usd(value.annual_value), note: 'this heating season' };
  if (row.id === 'eitc') return { amount: usd(value.annual_value), note: 'at tax time' };
  return { amount: usd(value.monthly_value), note: 'a month' };
}

function group(row) {
  if (row.kind === 'referral') return row.interested ? 'referrals' : 'other';
  const { calcResult } = row;
  if (!calcResult) return row.interested ? 'explore' : 'other';
  if (likely.includes(calcResult.status) && calcResult.annual_value > 0) return 'matches';
  return row.interested ? 'unlikely' : 'other';
}

export function summarize(state, snapshot = activeState(state)) {
  const rows = reportRows(assess(snapshot)).map(row => ({ ...row, about: about[row.id], value: valueText(row) }));
  const groups = { matches: [], explore: [], referrals: [], unlikely: [], other: [] };
  for (const row of rows) groups[group(row)].push(row);
  // Put what someone asked about first, then the larger amounts.
  const asked = { snap: 'food', husky: 'coverage', ceap: 'heat', care4kids: 'care', wic: 'food' };
  const wanted = row => Number(snapshot.answers[asked[row.id]] === 'yes');
  groups.matches.sort((a, b) => wanted(b) - wanted(a) || b.calcResult.annual_value - a.calcResult.annual_value);

  const amount = id => groups.matches.find(row => row.id === id)?.calcResult ?? { monthly_value: 0, annual_value: 0 };
  const monthly = ['snap', 'wic', 'care4kids'].reduce((sum, id) => sum + amount(id).monthly_value, 0);
  const yearly = ['ceap', 'eitc'].reduce((sum, id) => sum + amount(id).annual_value, 0);
  return {
    rows, groups, monthly, yearly, health: amount('husky').annual_value > 0,
    ...evaluateQuestionnaireState(snapshot),
  };
}

export function headline({ groups, monthly, yearly }) {
  const count = groups.matches.length;
  if (!count) return undefined;
  const parts = [monthly > 0 && `${usd(monthly)} a month`, yearly > 0 && `${usd(yearly)} once a year`].filter(Boolean);
  return { count, amount: parts.length ? `About ${parts.join(' plus ')}` : '' };
}

/** Says who an estimate leaves out, or that it may group people an agency would not. */
export function householdNotes({ profile, meta, calculation }) {
  if (!calculation) return [];
  const people = count => (count === 1 ? '1 adult' : `${count} adults`);
  const notes = [];
  if (profile.food_apart_adults) notes.push(`SNAP leaves out ${people(profile.food_apart_adults)} who ${profile.food_apart_adults === 1 ? 'buys' : 'buy'} food separately.`);
  if (profile.tax_apart_adults) notes.push(`Health coverage and tax credits leave out ${people(profile.tax_apart_adults)} who ${profile.tax_apart_adults === 1 ? 'files' : 'file'} taxes separately.`);
  if (notes.length) notes.push('Anyone left out can apply on their own.');
  const lines = notes.length ? [notes.join(' ')] : [];
  if (meta.housemates_unsettled) lines.push('Some adults in your home are counted with you because we need more answers or because the rules may group you. Ask the agency who counts when you apply.');
  return lines;
}
