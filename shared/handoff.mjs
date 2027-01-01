/**
 * How the tools pass answers to each other. The screener can fill in the calculator and
 * the letters, and the calculator can fill in the letters.
 *
 * Handoffs use sessionStorage, so they stay in one tab, end when it closes and never
 * reach a server. Each happens only when someone presses a button that says so.
 */

export const PAGES = { screener: 'benefits.html', calculator: 'calculator.html', toolkit: 'toolkit.html' };

/** A household profile from the screener. The calculator reads it once, then it is removed. */
export const CALCULATOR_KEY = 'liberty_ascent_calculator_handoff_v1';
/** Answers from the screener or calculator. The toolkit reads them once, then they are removed. */
export const PREFILL_KEY = 'liberty_ascent_prefill_v1';
/** The toolkit's own working copy for this tab. */
export const TOOLKIT_KEY = 'liberty_ascent_toolkit_v1';
/** The tool whose opening the last page already counted, so the toolkit doesn't count it twice. */
export const COUNTED_KEY = 'liberty_ascent_counted_tool_v1';

const isObject = value => value != null && typeof value === 'object' && !Array.isArray(value);

/** Reading sessionStorage can itself throw when a browser blocks site data. */
export function tabStorage() {
  try {
    return globalThis.sessionStorage ?? null;
  } catch {
    return null;
  }
}

/** The saved object, or null when there is none or it can't be read. */
export function readTab(key, storage = tabStorage()) {
  try {
    const value = JSON.parse(storage.getItem(key));
    return isObject(value) ? value : null;
  } catch {
    return null;
  }
}

/** Returns false when the browser blocks storage. The next page still opens, only blank. */
export function writeTab(key, value, storage = tabStorage()) {
  try {
    storage.setItem(key, JSON.stringify(value));
    return true;
  } catch {
    return false;
  }
}

export function clearTab(keys, storage = tabStorage()) {
  try {
    for (const key of keys) storage.removeItem(key);
  } catch {
    // Storage is blocked, so nothing was saved.
  }
}

/** Opens another tool. `from` tells that page where the person came from. */
export function openTool(page, from, hash = '') {
  window.location.href = `${PAGES[page]}?from=${from}${hash}`;
}
