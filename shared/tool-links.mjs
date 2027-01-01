/** Counts links to the after-screener tools on pages whose consent box lives in use-cases.js. */
import { countToolLink } from './tool-opens.mjs';

document.addEventListener('click', event => {
  const link = event.target.closest?.('a[href*="toolkit.html#tool="]');
  if (link && window.LAUseCases.hasConsent()) void countToolLink(new URLSearchParams(link.hash.slice(1)).get('tool'));
});
