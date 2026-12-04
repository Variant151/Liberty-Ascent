/**
 * Shared First-Party Analytics Client for Liberty Ascent Screener & Cliff Calculator.
 * Sends strictly anonymized metrics (zero PII, zero free-text) to /api/calculator/*
 * with automatic silent fallback so offline/static previews never break.
 */

export async function recordAnalyticsEvent({
  source = 'calculator',
  eventType,
  assessmentMode = 'none',
  ctRegion = 'unknown',
  metadata = {},
}) {
  if (!eventType || typeof fetch === 'undefined') return false;
  try {
    const resp = await fetch('/api/calculator/events', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        source,
        event_type: eventType,
        assessment_mode: assessmentMode,
        ct_region: ctRegion,
        metadata,
      }),
      credentials: 'omit',
      referrerPolicy: 'no-referrer',
      keepalive: true,
    });
    return resp.ok;
  } catch {
    return false;
  }
}

export async function recordAnalyticsSubmission(payload) {
  if (!payload || typeof fetch === 'undefined') return false;
  try {
    const resp = await fetch('/api/calculator/submissions', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
      credentials: 'omit',
      referrerPolicy: 'no-referrer',
      keepalive: true,
    });
    return resp.ok;
  } catch {
    return false;
  }
}
