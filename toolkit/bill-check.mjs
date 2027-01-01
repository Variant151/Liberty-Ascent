/**
 * Compares a medical bill with itself, with the insurer's explanation of benefits, and
 * with a good faith estimate. It only does arithmetic and matching on what the person
 * typed. A result is a question to ask, never a finding that a bill is wrong.
 */
import { toAmount } from './facts.mjs';

export const COVERAGE = { insured: 'Private or job insurance', medicare: 'Medicare', husky: 'HUSKY Health', none: 'No insurance, or I didn\u2019t use it' };
export const RECEIVED = { yes: 'Yes', no: 'No', different: 'Not as described', unsure: 'Not sure' };
/** CMS takes disputes when one provider charged at least this much over its estimate. */
export const ESTIMATE_GAP = 400;
/** Only these kinds of coverage send the person a share to compare. */
export const hasInsurerShare = coverage => !['husky', 'none'].includes(coverage);

const dollars = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' });
// Whole cents, so sums such as 0.1 + 0.2 compare exactly.
const cents = value => {
  const amount = toAmount(value);
  return amount == null ? null : Math.round(amount * 100);
};
const show = amount => dollars.format(amount / 100);
const same = value => String(value ?? '').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();

export function showDate(value) {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value ?? '');
  return match ? `${Number(match[2])}/${Number(match[3])}/${match[1]}` : String(value ?? '');
}

const isDuplicate = (a, b) => {
  if ((a.date || '') !== (b.date || '')) return false;
  const codes = [same(a.code), same(b.code)];
  // Different codes are different services, even when the bill describes them alike.
  if (codes[0] && codes[1]) return codes[0] === codes[1];
  return Boolean(same(a.service)) && same(a.service) === same(b.service);
};

/**
 * `findings` are worth asking about: `text` speaks to the person and `ask` goes in a letter.
 * `overEstimate` marks a gap big enough for the CMS dispute process.
 * `passed` lists checks that matched, and `todo` lists what is missing for the rest.
 */
export function checkBill(bill = {}) {
  const lines = (bill.billLines ?? []).filter(line => line.date || line.service || line.code || line.charge)
    .map((line, index) => ({ ...line, cents: cents(line.charge), name: `${line.service || (line.code ? `Code ${line.code}` : `Charge ${index + 1}`)}${line.date ? ` on ${showDate(line.date)}` : ''}`, notes: [] }));
  const total = cents(bill.billTotal);
  const credits = cents(bill.billCredits);
  const paid = cents(bill.billPaid) ?? 0;
  const due = cents(bill.billOwed);
  const findings = [];
  const passed = [];
  const todo = [];
  const priced = line => (line.cents == null ? '' : ` for ${show(line.cents)}`);

  // The charges themselves
  const repeats = new Map();
  lines.forEach((line, index) => {
    const first = lines.slice(0, index).find(earlier => isDuplicate(earlier, line));
    if (!first) return;
    repeats.set(first, (repeats.get(first) ?? 1) + 1);
    line.notes.push('Listed before');
  });
  for (const [line, count] of repeats) {
    const times = count === 2 ? 'twice' : `${count} times`;
    findings.push({
      text: `${line.name} is listed ${times}. Some care really does happen more than once in a day, so ask.`,
      ask: `${line.name} is listed ${times}. Please confirm each one was provided, or remove the repeat.`,
    });
  }
  if (lines.length > 1 && !repeats.size) passed.push('No charge is listed twice for the same day.');

  for (const line of lines) {
    if (line.received === 'no') {
      line.notes.push('Not received');
      findings.push({ text: `You marked ${line.name}${priced(line)} as care you didn\u2019t get.`, ask: `I have no record of receiving ${line.name}${priced(line)}. Please show me the record of this service, or remove it.` });
    } else if (line.received === 'different') {
      line.notes.push('Not as described');
      findings.push({ text: `You marked ${line.name}${priced(line)} as different from the care you got.`, ask: `${line.name}${priced(line)} does not match the care I received. Please check the description, date, and billing code.` });
    } else if (line.received === 'unsure') {
      line.notes.push('Check your records');
      todo.push(`Compare ${line.name} with your medical records or visit summary.`);
    }
  }
  if (!lines.length) todo.push('Add each charge from an itemized bill to look for repeats and care you didn\u2019t get.');
  else if (lines.some(line => !line.received)) todo.push('Mark whether you got each service.');
  else if (lines.every(line => line.received === 'yes')) passed.push('You got every service listed.');

  // The bill's own arithmetic
  const sum = lines.reduce((result, line) => result + (line.cents ?? 0), 0);
  if (lines.length) {
    const unpriced = lines.filter(line => line.cents == null);
    if (unpriced.length) todo.push(`Add an amount for ${unpriced.map(line => line.name).join(', ')}.`);
    else if (total == null) todo.push('Add the total charges printed on the bill to check them against the list.');
    else if (sum === total) passed.push('The charges add up to the printed total.');
    else {
      findings.push({
        text: `The charges you listed add up to ${show(sum)}, but the bill\u2019s total is ${show(total)}. First make sure every charge is on your list.`,
        ask: `The charges listed add up to ${show(sum)}, but the total charges on the bill are ${show(total)}. Please explain the ${show(Math.abs(total - sum))} difference.`,
      });
    }
  }
  if (total == null || due == null || credits == null) {
    todo.push('Add the total charges, the insurance payments and discounts (0 if none), and the amount due to check the bill\u2019s math.');
  } else {
    const expected = total - credits - paid;
    if (expected < 0) {
      findings.push({
        text: `Payments and discounts come to ${show(-expected)} more than the charges. Ask whether you\u2019re owed a refund.`,
        ask: `Payments and discounts on this account come to ${show(-expected)} more than the charges. Please tell me whether I am owed a refund.`,
      });
    } else if (due > expected) {
      findings.push({
        text: `After payments and discounts, ${show(expected)} should be left, but the bill asks for ${show(due)}. A payment may be missing.`,
        ask: `After payments and discounts, I calculate a balance of ${show(expected)}, but the bill asks for ${show(due)}. Please check that every payment was credited.`,
      });
    } else if (due < expected) {
      todo.push(`The amount due is ${show(expected - due)} lower than the math suggests. Look for a payment or discount you haven\u2019t entered.`);
    } else passed.push('The amount due matches the charges minus payments and discounts.');
  }

  // Against the insurer or the estimate. What the person already paid counts toward both.
  const asked = due == null ? null : due + paid;
  if (hasInsurerShare(bill.billCoverage)) {
    const share = cents(bill.billShare);
    if (share == null || asked == null) todo.push('Add the amount due and the share on your explanation of benefits to compare them. No explanation yet? Ask your insurer whether it got the claim.');
    else if (asked > share) {
      findings.push({
        text: `${paid ? `With what you\u2019ve paid, this bill comes to ${show(asked)}` : `The bill asks for ${show(asked)}`}. Your insurer says your share is ${show(share)}, which is ${show(asked - share)} less.`,
        ask: `My insurer\u2019s explanation of benefits says my share is ${show(share)}, but ${paid ? `this bill and what I already paid come to ${show(asked)}` : `this bill asks for ${show(asked)}`}. Please correct the ${show(asked - share)} difference or explain it.`,
      });
    } else passed.push('The bill isn\u2019t more than the share your insurer lists.');
  }
  if (bill.billCoverage === 'none') {
    const estimate = cents(bill.billEstimate);
    if (estimate == null || asked == null) todo.push('Add the amount due and your good faith estimate to compare them. If you never got an estimate, ask the provider why.');
    else if (asked - estimate >= ESTIMATE_GAP * 100) {
      findings.push({
        overEstimate: true,
        text: `The bill is ${show(asked - estimate)} over your good faith estimate. CMS has a dispute process for bills at least $${ESTIMATE_GAP} over. See the notes for its time limit.`,
        ask: `This bill is ${show(asked - estimate)} more than the good faith estimate of ${show(estimate)} I was given. Please lower it to the estimate or explain the difference.`,
      });
    } else if (asked > estimate) {
      findings.push({
        text: `The bill is ${show(asked - estimate)} over your good faith estimate. That\u2019s below the $${ESTIMATE_GAP} CMS looks for in a dispute, but you can still ask why.`,
        ask: `This bill is ${show(asked - estimate)} more than the good faith estimate of ${show(estimate)} I was given. Please explain the difference.`,
      });
    } else passed.push('The bill isn\u2019t more than your good faith estimate.');
  }

  return { lines, sum, findings, passed, todo };
}
