/** Passes screener answers to other pages in this tab, only when someone asks for it. */
import { activeState } from './state.mjs';

// The page that reads the prefill data. Set to null to hide its button on the
// results page.
export const toolkitPage = 'toolkit.html';

const prefillKey = 'liberty_ascent_prefill_v1';
const toolkitKey = 'liberty_ascent_toolkit_v1';

export function savePrefill(state, programs) {
  try {
    sessionStorage.setItem(prefillKey, JSON.stringify({ version: 1, snapshot: activeState(state), programs }));
  } catch { /* The destination page also works without prefilled answers. */ }
}

export function clearPrefill() {
  try {
    sessionStorage.removeItem(prefillKey);
    sessionStorage.removeItem(toolkitKey);
  } catch { /* Storage is unavailable, so nothing was saved. */ }
}
