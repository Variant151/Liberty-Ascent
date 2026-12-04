export const unknown = 'unknown';
export const skipped = 'skipped';
export const frequencies = { weekly: 'Weekly', biweekly: 'Every two weeks', semimonthly: 'Twice monthly', monthly: 'Monthly', yearly: 'Yearly' };
export const sources = { wages: 'Wages', self: 'Self-employment', benefits: 'Benefits or pension', support: 'Support payments', other: 'Other income' };
export const known = value => value != null && value !== unknown && value !== skipped;

const option = (options, value) => typeof value === 'string' && Object.hasOwn(options, value);
const bounded = (value, min, max) => Number.isFinite(value) && value >= min && value <= max;
const cents = value => Math.abs(value * 100 - Math.round(value * 100)) < 0.00001;

export function validDate(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value) || value < '1900-01-01' || value > '2199-12-31') return false;
  const parsed = new Date(value);
  return Number.isFinite(+parsed) && parsed.toISOString().slice(0, 10) === value;
}

function amountValid(value, limits) {
  return bounded(value, limits.min ?? 0, limits.max ?? 100_000_000) && cents(value);
}

export function valid(question, value) {
  if (value === unknown || value === skipped) return true;
  const limits = question.validation ?? {};
  switch (question.type) {
    case 'choice':
      return option(question.options, value);
    case 'multi':
      return Array.isArray(value) && value.length > 0 && value.length <= (limits.maxItems ?? Object.keys(question.options).length) &&
        new Set(value).size === value.length && value.every(item => option(question.options, item)) &&
        (value.length === 1 || !limits.exclusive?.some(item => value.includes(item)));
    case 'integer':
      return Number.isInteger(value) && bounded(value, limits.min ?? 0, limits.max ?? 1000);
    case 'money':
      return amountValid(value, limits);
    case 'zip':
      return typeof value === 'string' && /^\d{5}$/.test(value);
    case 'date':
      return validDate(value);
    case 'month':
      return typeof value === 'string' && /^\d{4}-\d{2}$/.test(value) && validDate(`${value}-01`);
    case 'monthOfYear':
      return Number.isInteger(value) && bounded(value, 1, 12);
    case 'moneyPeriod':
      return value != null && amountValid(value.amount, limits) && option(question.options ?? frequencies, value.frequency);
    case 'moneyList':
      return Array.isArray(value) && value.length > 0 && value.length <= (limits.maxItems ?? 20) &&
        value.every(item => amountValid(item, limits));
    case 'yearRange':
      return value != null && [value.start, value.end].every(year =>
        Number.isInteger(year) && bounded(year, limits.min ?? 1900, limits.max ?? 2199)) && value.start <= value.end;
    case 'income':
      return value === 'none' || (Array.isArray(value) && value.length > 0 && value.length <= 50 && value.every(row =>
        row != null && option(sources, row.source) && option(frequencies, row.frequency) && amountValid(row.amount, limits)));
    default:
      return false;
  }
}
