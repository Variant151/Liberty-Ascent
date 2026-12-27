/**
 * Opt-in analytics for the Screener and Cliff Calculator.
 *
 * Nothing is sent until the visitor checks the consent box on the page. Consent lives in
 * memory for this page visit only. After opting in, the page sends fixed event codes and
 * one rounded summary per run. Failures never interrupt the tools.
 */

const SEND_DELAY_MS = 1800;
let consented = false;
let runId;
let latestSummary = null;
let timer;
let sentEvents = new Set();

async function post(endpoint, body) {
  try {
    const response = await fetch(`/api/calculator/${endpoint}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
      credentials: 'omit',
      referrerPolicy: 'no-referrer',
      keepalive: true,
    });
    return response.ok;
  } catch {
    return false;
  }
}

function scheduleSummary() {
  clearTimeout(timer);
  if (!consented || !latestSummary) return;
  timer = setTimeout(() => {
    runId ??= crypto.randomUUID();
    void post('submissions', { id: runId, ...latestSummary });
  }, SEND_DELAY_MS);
}

export function hasConsent() {
  return consented;
}

export function setConsent(value) {
  consented = value === true;
  scheduleSummary();
}

/** Forgets the current run, so a reset or a new assessment is never mixed with the last one. */
export function resetAnalyticsRun() {
  clearTimeout(timer);
  latestSummary = null;
  runId = undefined;
  sentEvents = new Set();
}

export async function recordAnalyticsEvent({ source = 'calculator', eventType, assessmentMode = 'none', ctRegion = 'unknown' }) {
  if (eventType === 'assessment_started') resetAnalyticsRun();
  if (!consented || !eventType) return false;
  // Going back and forth between steps counts once per run.
  const key = `${source}:${eventType}:${assessmentMode}`;
  if (sentEvents.has(key)) return false;
  sentEvents.add(key);
  return post('events', { source, event_type: eventType, assessment_mode: assessmentMode, ct_region: ctRegion });
}

/**
 * Keeps the latest summary in memory and sends it shortly after the visitor stops
 * making changes, only if they opted in. Takes the result of buildAnalyticsPayload().
 */
export function recordAnalyticsSubmission({ summary, assessment_mode: assessmentMode }) {
  latestSummary = { ...summary, assessment_mode: assessmentMode };
  scheduleSummary();
}

/** Adds the unchecked consent box to a page. This is the only place its wording lives. */
export function mountAnalyticsConsent(container) {
  const label = document.createElement('label');
  label.className = 'analytics-consent';
  const input = document.createElement('input');
  input.type = 'checkbox';
  input.autocomplete = 'off';
  input.checked = consented;
  input.addEventListener('change', () => setConsent(input.checked));
  const text = document.createElement('span');
  const title = document.createElement('strong');
  title.textContent = 'Optional: share a rounded summary to help improve this tool';
  const detail = document.createElement('small');
  detail.textContent = 'If checked, we store your region (not your town), household size, income rounded to the nearest $1,000, estimated program results, and which buttons you use here. We never send your name, town, exact amounts, rent, or your answers about pregnancy or disability, but program results such as WIC can hint at them. We use these for research and to improve and build Liberty Ascent. Leave it unchecked and nothing is shared. Unchecking stops future sharing. The hosting provider may process basic connection data.';
  text.append(title, detail);
  label.append(input, text);
  container.replaceChildren(label);
}
