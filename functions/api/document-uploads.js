/** Cloudflare Pages Function: /api/document-uploads. Counts how notices are chosen. The file never leaves the browser. */
import { DOCUMENT_CHOICES } from '../../shared/codes.mjs';
import { countChoice } from '../_shared/monthly-counts.js';

export const onRequest = (context) => countChoice(context, { table: 'document_upload_counts', fields: DOCUMENT_CHOICES, maxBytes: 128 });
