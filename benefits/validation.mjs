export const unknown = 'unknown';
export const skipped = 'skipped';
export const frequencies = { weekly: 'Weekly', biweekly: 'Every two weeks', semimonthly: 'Twice monthly', monthly: 'Monthly', yearly: 'Yearly' };
export const sources = { wages: 'Wages', self: 'Self-employment', benefits: 'Benefits or pension', support: 'Support payments', other: 'Other income' };
export const known = value => value != null && value !== unknown && value !== skipped;

export function valid(question, value) {
  if (value === unknown || value === skipped) return true;
  if (question.type === 'choice') return Object.hasOwn(question.options, value);
  if (value === 'none') return true;
  return Array.isArray(value) && value.length > 0 && value.every(row =>
    Object.hasOwn(sources, row.source) && Object.hasOwn(frequencies, row.frequency) &&
    typeof row.amount === 'number' && Number.isFinite(row.amount) && row.amount >= 0);
}
