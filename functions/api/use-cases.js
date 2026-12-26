/** Cloudflare Pages Function: /api/use-cases. Counts opt-in choices on the home page and in the library. */
import { USE_CASES } from '../../shared/codes.mjs';
import { countChoice } from '../_shared/monthly-counts.js';

export const onRequest = (context) => countChoice(context, {
  table: 'use_case_counts', fields: USE_CASES, columns: { event: 'event_type' }, maxBytes: 256,
});
