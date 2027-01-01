/** Pieces shared by the admin pages. They are plain HTML with no scripts. */

const NAMES = {
  husky_health: 'HUSKY Health', snap: 'SNAP', care4kids: 'Care 4 Kids', ceap: 'Energy assistance', wic: 'WIC', eitc: 'Tax credits (EITC)',
  eastern: 'Eastern', north_central: 'North Central', northwest: 'Northwest', south_central: 'South Central', southwest: 'Southwest',
  quick: 'Quick', full: 'Full', detailed: 'Detailed', deep: 'Deep',
  understand_notice: 'Understand a notice', find_benefits: 'Find benefits', prepare_response: 'Prepare a response', find_help: 'Find help', explore: 'Just looking',
  'hours-log': 'Work hours log', 'dss-cover-sheet': 'DSS cover sheet', 'change-report': 'Report a change', 'bill-check': 'Medical bill checker', 'bill-dispute': 'Medical bill dispute',
  husky: 'HUSKY', legal_help: 'Legal help', housing_utilities: 'Housing and utilities', income_work: 'Income and work',
  family_safety: 'Family and safety', basic_needs: 'Basic needs',
  upload_accepted: 'File chosen, accepted', upload_rejected: 'File chosen, refused', camera_accepted: 'Photo taken, accepted', camera_rejected: 'Photo taken, refused',
};

export const escapeHtml = (value) => String(value ?? '').replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const e = escapeHtml;
export const number = (value) => Number(value).toLocaleString('en-US');
export const percent = (part, whole) => (whole ? `${Math.round((100 * part) / whole)}%` : 'n/a');
export const nameOf = (key) => NAMES[key] ?? String(key).replaceAll('_', ' ').replace(/^./, (c) => c.toUpperCase());
export const dayLabel = (day) => new Date(`${day}T00:00:00Z`).toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' });
export const link = (href, text) => `<a href="${e(href)}">${text}</a>`;


export const NOTHING = '<p class="admin-empty">Nothing recorded in this period.</p>';

export function tile(label, value, note) {
  return `<li><span>${label}</span><strong>${value}</strong><small>${note}</small></li>`;
}

/** Draws { label, total } points as columns, with the same numbers in a table. */
export function columnChart(points, { subject, first, peak }) {
  if (!points.some(({ total }) => total)) return NOTHING;
  const top = Math.max(...points.map(({ total }) => total));
  const step = 720 / points.length;
  const width = Math.min(24, step - Math.min(2, step / 4));
  const curve = Math.min(2, width / 2);
  const columns = points.map(({ label, total }, i) => {
    const height = total ? Math.max(3, (total / top) * 140) : 0;
    const x = i * step;
    // The clear rectangle makes the whole column answer to the pointer.
    return `<g><title>${e(label)}: ${number(total)}</title><rect class="hit" x="${x.toFixed(1)}" y="0" width="${step.toFixed(1)}" height="160"/>${
      height ? `<path d="M${(x + (step - width) / 2).toFixed(1)} 160v-${(height - curve).toFixed(1)}q0-${curve} ${curve}-${curve}h${(width - 2 * curve).toFixed(1)}q${curve} 0 ${curve} ${curve}v${(height - curve).toFixed(1)}z"/>` : ''}</g>`;
  }).join('');
  const rows = points.filter(({ total }) => total)
    .map(({ label, total }) => `<tr><th scope="row">${e(label)}</th><td>${number(total)}</td></tr>`).join('');
  return `<figure class="admin-trend">
    <p class="admin-scale">${peak}: ${number(top)}</p>
    <svg viewBox="0 0 720 160" role="img" aria-label="${subject}. The table below lists the numbers." preserveAspectRatio="none">${columns}</svg>
    <figcaption><span>${e(points[0].label)}</span><span>${e(points.at(-1).label)}</span></figcaption>
    <details class="disclosure"><summary>Show as a table</summary><table class="admin-table"><thead><tr><th scope="col">${first}</th><th scope="col">Count</th></tr></thead><tbody>${rows}</tbody></table></details>
  </figure>`;
}

export function adminPage({ title, nav, main, style }) {
  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>${title} | Liberty Ascent</title>
  <style nonce="${style.nonce}">${style.css}</style>
</head>
<body class="admin">
  <a class="skip-link" href="#main">Skip to main content</a>
  <header class="site-header"><div class="header-inner">
    <a class="brand" href="/admin"><span class="brand-mark" aria-hidden="true"><svg viewBox="0 0 48 48" focusable="false"><path d="M4 35 17 15l7 10 6-8 14 18H4Z"/><path d="M4 39c8-5 13 5 21 0s13 5 21 0"/></svg></span><strong>Liberty Ascent admin</strong></a>
    <nav class="admin-nav" aria-label="Admin">${nav}<a href="/">View site</a></nav>
  </div></header>
  <main id="main" class="section-wrap" tabindex="-1">
    ${main}
  </main>
</body>
</html>
`;
}
