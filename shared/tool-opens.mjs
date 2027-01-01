/**
 * Counts how often people open the tools that come after the screener. Each page calls this
 * only after a visitor ticks its box. It sends the tool's code and nothing typed into it.
 */
import { TOOL_OPENS } from './codes.mjs';
import { COUNTED_KEY, clearTab, readTab, writeTab } from './handoff.mjs';

/** `source` is 'questionnaire' from the screener results and 'site' from anywhere else. */
export async function countToolOpen(tool, source = 'site') {
  if (!TOOL_OPENS.includes(tool)) return false;
  try {
    const response = await fetch('/api/tool-opens', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ tool, source }),
      credentials: 'omit',
      referrerPolicy: 'no-referrer',
      keepalive: true,
    });
    return response.ok;
  } catch {
    return false;
  }
}

/** Counts a link to a tool as it is followed, and tells the letters page not to count it again. */
export function countToolLink(tool, source) {
  if (TOOL_OPENS.includes(tool)) writeTab(COUNTED_KEY, { tool });
  return countToolOpen(tool, source);
}

/** The tool the last page already counted, if any. Reading it once clears it. */
export function takeCounted() {
  const tool = readTab(COUNTED_KEY)?.tool;
  clearTab([COUNTED_KEY]);
  return tool;
}
