/**
 * Keeps the header, phone menu and footer the same on every page.
 *
 * The HTML files stay complete, so they still open without a build. Each shared
 * block sits between marker comments, and this script rewrites what is between
 * them. To change the menu or footer, edit this file and run `npm run sync:chrome`.
 *
 *   node scripts/sync-chrome.mjs           rewrite the pages
 *   node scripts/sync-chrome.mjs --check   fail if a page is out of date
 */
import { readFile, writeFile } from 'node:fs/promises';
import { fileURLToPath, pathToFileURL } from 'node:url';

/** `nav` is the menu entry to mark as current. `base` goes in front of links. */
export const PAGES = {
  'index.html': { nav: 'home' },
  'benefits.html': { nav: 'questionnaire' },
  'calculator.html': { nav: 'calculator' },
  'toolkit.html': { nav: 'toolkit' },
  'resources.html': { nav: 'library' },
  'privacy.html': {},
  // Shown at any address, so its links start from the site root.
  '404.html': { base: '/' },
};

const ICONS = {
  home: '<path d="m3 10 9-7 9 7v9a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z"/>',
  questionnaire: '<path d="M9 5h10M9 12h10M9 19h10M4 5l1 1 1.5-2M4 12l1 1 1.5-2M4 19l1 1 1.5-2"/>',
  calculator: '<path d="M5 20V10m7 10V4m7 16v-7"/>',
  toolkit: '<path d="M6 3h8l4 4v14H6zM14 3v5h4M9 12h6m-6 4h6"/>',
  library: '<path d="M4 5.5a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2V21a3 3 0 0 0-3-2H4zm16 0a2 2 0 0 0-2-2h-4a2 2 0 0 0-2 2V21a3 3 0 0 1 3-2h5z"/>',
  support: '<circle cx="12" cy="12" r="9"/><path d="M9 9.4a3 3 0 0 1 6 .5c0 1.6-3 2.1-3 3.9m0 2.7h.01"/>',
  place: '<path d="M19 10c0 4.8-7 9.7-7 9.7S5 14.8 5 10a7 7 0 1 1 14 0Z"/><circle cx="12" cy="10" r="2"/>',
};
const icon = name => `<svg class="icon" viewBox="0 0 24 24" aria-hidden="true" focusable="false">${ICONS[name]}</svg>`;
const MARK = '<span class="brand-mark" aria-hidden="true"><svg viewBox="0 0 48 48" focusable="false"><path d="M4 35 17 15l7 10 6-8 14 18H4Z"/><path d="M4 39c8-5 13 5 21 0s13 5 21 0"/></svg></span>';

const MENU = [
  ['home', 'Home', 'index.html#top'],
  ['questionnaire', 'Screener', 'benefits.html'],
  ['calculator', 'Calculator', 'calculator.html'],
  ['toolkit', 'Letters', 'toolkit.html'],
  ['library', 'Library', 'resources.html'],
];
const TOOLS = ['tools', 'Tools', 'index.html#start-here'];
const HELP = ['support', 'Get help', 'index.html#find-help'];

export function chrome(page) {
  const { nav, base = '' } = PAGES[page];
  // Links to a section of the page you are on should not reload it.
  const href = target => (target.startsWith(`${page}#`) ? target.slice(page.length) : base + target);
  const item = ([id, label, target], content = label) =>
    `<a href="${href(target)}" data-nav="${id}"${id === nav ? ' aria-current="page"' : ''}>${content}</a>`;
  const links = rows => rows.map(([label, target]) => `            <li><a href="${href(target)}">${label}</a></li>`).join('\n');

  return {
    header: `
  <header class="site-header">
    <div class="header-inner">
      <a class="brand" href="${href('index.html#top')}" aria-label="Liberty Ascent home">${MARK}<strong>Liberty Ascent</strong></a>
      <nav class="desktop-nav" aria-label="Main navigation">
        ${[...MENU, TOOLS].map(entry => item(entry)).join('\n        ')}
      </nav>
      <a class="header-help" href="${href(HELP[2])}" data-nav="support">${icon('support')} Get help</a>
      <span class="region-label">${icon('place')} Connecticut</span>
    </div>
  </header>
  <nav class="mobile-nav" aria-label="Main navigation">
    ${[...MENU, HELP].map(entry => item(entry, `${icon(entry[0])}<span>${entry[1]}</span>`)).join('\n    ')}
  </nav>
  `,
    footer: `
  <footer class="site-footer">
    <div class="footer-inner">
      <div class="footer-about">
        <a class="brand brand-footer" href="${href('index.html#top')}" aria-label="Liberty Ascent home">${MARK}<strong>Liberty Ascent</strong></a>
        <p>Free, plain-language help with Connecticut benefits. We are not a government agency or a law firm, and this is not legal advice.</p>
        <p><a href="${href('privacy.html')}">Privacy and terms</a></p>
      </div>
      <nav class="footer-links" aria-label="More on this site">
        <div>
          <h2>Find help</h2>
          <ul>
${links([['Benefits screener', 'benefits.html'], ['Raise calculator', 'calculator.html'], ['Resource library', 'resources.html'], ['Forms and applications', 'resources.html?tab=forms#browse']])}
          </ul>
        </div>
        <div>
          <h2>Get it done</h2>
          <ul>
${links([['Letters and worksheets', 'toolkit.html'], ['Log work hours', 'toolkit.html#tool=hours-log'], ['Report a change to DSS', 'toolkit.html#tool=change-report'], ['Check a medical bill', 'toolkit.html#tool=bill-check'], ['Dispute a medical bill', 'toolkit.html#tool=bill-dispute'], ['Check a notice', 'index.html#understand'], ['Prepare for eviction court', 'index.html#housing-route'], ['Ask DSS for a hearing', 'index.html#dss-builder']])}
          </ul>
        </div>
        <div class="footer-call">
          <h2>Talk to someone</h2>
          <ul>
            <li><a href="tel:211">Call 2-1-1 for local help</a></li>
            <li><a href="tel:18556266632">DSS: 1&#8209;855&#8209;626&#8209;6632</a></li>
            <li><a href="tel:18004533320">Statewide Legal Services: 1&#8209;800&#8209;453&#8209;3320</a></li>
${links([['More places to call', 'index.html#find-help']])}
          </ul>
        </div>
      </nav>
    </div>
    <div class="footer-studio">
      <a href="https://nightpeakstudio.com/" target="_blank" rel="noopener noreferrer">
        <img src="${base}assets/nightpeak-studio.webp" width="54" height="54" alt="" loading="lazy">
        <span>Designed and built by <strong>Nightpeak Studio</strong> <small>Websites, video editing and writing</small></span>
      </a>
    </div>
  </footer>
  `,
  };
}

export function applyChrome(html, page) {
  let output = html;
  for (const [name, block] of Object.entries(chrome(page))) {
    const pattern = new RegExp(`(<!-- shared ${name}: [^>]*-->)[\\s\\S]*?(<!-- /shared ${name} -->)`);
    if (!pattern.test(output)) throw new Error(`${page} has no "shared ${name}" markers`);
    output = output.replace(pattern, (_, open, close) => open + block + close);
  }
  return output;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const root = new URL('../', import.meta.url);
  const check = process.argv.includes('--check');
  for (const page of Object.keys(PAGES)) {
    const file = fileURLToPath(new URL(page, root));
    // Git may check files out with Windows line endings.
    const html = (await readFile(file, 'utf8')).replaceAll('\r\n', '\n');
    const updated = applyChrome(html, page);
    if (updated === html) continue;
    if (check) {
      console.error(`${page} is out of date. Run "npm run sync:chrome".`);
      process.exitCode = 1;
    } else {
      await writeFile(file, updated);
      console.log(`Updated ${page}`);
    }
  }
}
