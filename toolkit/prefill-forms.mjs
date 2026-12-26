/**
 * Fills blank contact fields in the older index.html forms from the details
 * already entered in the toolkit. It never overwrites typing, and never answers
 * a legal question. The "safe" phone, email, and mailing fields in the housing
 * packet stay blank on purpose: only the person can say what is safe.
 */
import { loadToolkit } from './facts.mjs';

export const FORM_FIELDS = {
  '#letter-name': 'name', '#letter-address': 'address', '#letter-phone': 'phone', '#letter-id': 'clientId',
  '#housing-name': 'name', '#housing-address': 'address', '#housing-town': 'town', '#housing-landlord': 'landlord',
  '#hm5-signer-name': 'name', '#hm5-signer-address': 'address', '#hm5-signer-phone': 'phone',
};

export function prefillForms(root, facts) {
  let filled = 0;
  for (const [selector, key] of Object.entries(FORM_FIELDS)) {
    const input = root.querySelector(selector);
    if (!input || input.value || !facts[key]) continue;
    // One-line inputs drop line breaks, which would run an address together.
    input.value = input.tagName === 'TEXTAREA' ? facts[key] : facts[key].split('\n').map(line => line.trim()).filter(Boolean).join(', ');
    input.dispatchEvent(new Event('input', { bubbles: true }));
    filled += 1;
  }
  return filled;
}

if (typeof document !== 'undefined' && prefillForms(document, loadToolkit().facts)) {
  const note = document.createElement('p');
  note.className = 'field-hint';
  note.textContent = 'We filled in contact details you entered in Letters and worksheets. Check them before you use this form.';
  document.querySelector('#response-route-field')?.after(note);
}
