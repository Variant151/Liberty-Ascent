/** Passes screener answers to the letters and worksheets, only when someone asks for it. */
import { CALCULATOR_KEY, PREFILL_KEY, TOOLKIT_KEY, clearTab, writeTab } from '../shared/handoff.mjs';
import { activeState } from './state.mjs';

export function savePrefill(state, programs) {
  writeTab(PREFILL_KEY, { version: 1, snapshot: activeState(state), programs });
}

/** Starting over in the screener also clears what it passed to the other tools. */
export function clearPrefill() {
  clearTab([PREFILL_KEY, TOOLKIT_KEY, CALCULATOR_KEY]);
}
