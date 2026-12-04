/**
 * Drop-in Embed Script for the Liberty Ascent CT Benefits Cliff Calculator.
 *
 * Usage:
 *   <div id="ct-benefits-calculator"
 *        data-src="https://your-site.pages.dev/calculator.html"
 *        data-height="960px"></div>
 *   <script src="https://your-site.pages.dev/embed-widget.js" defer></script>
 */
(function () {
  const container = document.getElementById('ct-benefits-calculator');
  if (!container) return;
  const src = container.getAttribute('data-src') || './calculator.html';
  const height = container.getAttribute('data-height') || '960px';
  const iframe = document.createElement('iframe');
  iframe.src = new URL(src, window.location.href).toString();
  iframe.style.width = '100%';
  iframe.style.height = height;
  iframe.style.border = 'none';
  iframe.style.borderRadius = '16px';
  iframe.style.boxShadow = '0 12px 34px rgba(29, 57, 48, 0.12)';
  iframe.title = 'Liberty Ascent Connecticut Income & Benefits Cliff Calculator';
  iframe.loading = 'lazy';
  container.innerHTML = '';
  container.appendChild(iframe);
})();
