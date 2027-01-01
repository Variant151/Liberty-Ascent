/** The pieces every letter and worksheet is built from. render.mjs draws them. */
import { toAmount } from './facts.mjs';

export const dollars = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' });
export const money = value => {
  const amount = toAmount(value);
  return amount == null ? '' : dollars.format(amount);
};
export const lines = value => String(value ?? '').split('\n').map(line => line.trim()).filter(Boolean);
export const blank = (value, hint) => String(value ?? '').trim() || `[${hint}]`;
export const sentence = value => {
  const clean = String(value ?? '').trim();
  return !clean || /[.!?]$/.test(clean) ? clean : `${clean}.`;
};

export function letter(v, { to, subject, body, enclosures }) {
  return {
    kind: 'letter',
    blocks: [
      { type: 'lines', lines: [blank(v.name, 'Your full name'), ...(lines(v.address).length ? lines(v.address) : ['[Your mailing address]']), v.phone, v.email].filter(Boolean) },
      { type: 'text', text: blank(v.date, 'Date') },
      { type: 'lines', lines: to.filter(Boolean) },
      { type: 'text', text: `Subject: ${subject}`, strong: true },
      ...body.filter(Boolean),
      { type: 'lines', lines: ['Sincerely,', '', '', '______________________________', blank(v.name, 'Your full name')] },
      ...(enclosures ? [{ type: 'text', text: `Enclosed: ${enclosures}` }] : []),
    ],
  };
}
export const p = text => ({ type: 'text', text });
export const h = text => ({ type: 'heading', text });
export const list = items => ({ type: 'list', items });
export const checks = items => ({ type: 'checks', items });
export const table = (head, rows, foot) => ({ type: 'table', head, rows, foot });
