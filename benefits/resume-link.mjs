/** Offers the saved screener on the home page. It reads only the save date, never the answers. */
import { keepDays, savedKey } from './progress.mjs';

const day = 24 * 60 * 60 * 1000;

/** When the saved copy was made, or undefined when there is nothing current to go back to. */
export function savedDate(text, now = Date.now()) {
  try {
    const { version, savedAt } = JSON.parse(text) ?? {};
    const age = now - savedAt;
    return version === 1 && age > -day && age <= keepDays * day ? new Date(savedAt) : undefined;
  } catch {
    return undefined;
  }
}

function showResume(link) {
  let date;
  try { date = savedDate(localStorage.getItem(savedKey)); } catch { /* Storage is blocked, so nothing was saved. */ }
  link.hidden = !date;
  if (date) link.querySelector('small').textContent = `Your screener answers from ${date.toLocaleDateString('en-US', { month: 'long', day: 'numeric' })}`;
}

const link = globalThis.document?.querySelector('#resume-screener');
if (link) {
  showResume(link);
  // The Back button can bring this page back as it was before the answers were deleted.
  window.addEventListener('pageshow', () => showResume(link));
}
