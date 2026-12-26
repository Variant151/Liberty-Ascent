/** Line chart of what a household has left at each level of pay. Colors come from calculator.css. */
import { sweepCliffCurve } from './ct-rules-engine.mjs';
import { PROGRAM_LABELS, dollars } from './raise-advice.mjs';

const STEP = 1000;
const HEIGHT = 300;
const PAD = { left: 48, right: 16, top: 34, bottom: 44 };
const PROGRAMS = Object.keys(PROGRAM_LABELS);
const thousands = value => (value ? `$${Math.round(value / 1000)}k` : '$0');

/** Places where a little more pay leaves the household at least $600 worse off, with the benefit that falls most. */
export function findDrops(points) {
  return points.slice(1).flatMap((point, index) => {
    const before = points[index];
    const loss = before.net_resources - point.net_resources;
    if (loss < 600) return [];
    const cause = PROGRAMS.reduce((worst, key) => (before[key] - point[key] > before[worst] - point[worst] ? key : worst));
    return [{ pay: point.gross_income, loss, label: PROGRAM_LABELS[cause] }];
  });
}

function niceStep(max, count) {
  const raw = max / count;
  return [10000, 20000, 25000, 50000, 100000, 200000].find(step => step >= raw) ?? 500000;
}

export function mountCliffChart(root) {
  const plot = root.querySelector('[data-plot]');
  const tip = root.querySelector('[data-tip]');
  const body = root.querySelector('tbody');
  let latest;
  let scale;
  let width = 0;

  function draw() {
    if (!latest || !width) return;
    const { points, comparison, maxPay } = latest;
    const top = Math.max(...points.map(point => Math.max(point.net_resources, point.gross_income))) * 1.05;
    const x = pay => PAD.left + (pay / maxPay) * (width - PAD.left - PAD.right);
    const y = value => HEIGHT - PAD.bottom - (value / top) * (HEIGHT - PAD.top - PAD.bottom);
    scale = { x, y };
    const ticks = (max, count) => {
      const step = niceStep(max, count);
      return Array.from({ length: Math.floor(max / step) + 1 }, (_, index) => index * step);
    };
    const grid = ticks(top, 4).map(value => `<line class="chart-grid" x1="${PAD.left}" x2="${width - PAD.right}" y1="${y(value)}" y2="${y(value)}"/>
      <text class="chart-tick" x="${PAD.left - 8}" y="${y(value) + 4}" text-anchor="end">${thousands(value)}</text>`).join('');
    const axis = ticks(maxPay, width < 480 ? 3 : 6).map(value => `<text class="chart-tick" x="${x(value)}" y="${HEIGHT - PAD.bottom + 18}" text-anchor="middle">${thousands(value)}</text>`).join('');
    // Label the biggest drops first and leave out any label that would run into another.
    const taken = [];
    const drops = findDrops(points).sort((a, b) => b.loss - a.loss).map(({ pay, label }) => {
      const half = label.length * 3.4 + 6;
      const center = Math.min(Math.max(x(pay), PAD.left + half), width - PAD.right - half);
      const fits = taken.every(([start, end]) => center + half < start || center - half > end);
      if (fits) taken.push([center - half, center + half]);
      return `<line class="chart-drop" x1="${x(pay)}" x2="${x(pay)}" y1="${PAD.top - 6}" y2="${HEIGHT - PAD.bottom}"/>
        ${fits ? `<text class="chart-label" x="${center}" y="${PAD.top - 14}" text-anchor="middle">${label}</text>` : ''}`;
    }).join('');
    const line = points.map((point, index) => `${index ? 'L' : 'M'}${x(point.gross_income).toFixed(1)},${y(point.net_resources).toFixed(1)}`).join('');
    const dot = (side, className) => `<circle class="chart-dot ${className}" cx="${x(side.annual_gross_income)}" cy="${y(side.net_resources_annual)}" r="6"/>`;
    plot.innerHTML = `<svg width="${width}" height="${HEIGHT}" viewBox="0 0 ${width} ${HEIGHT}" role="img" aria-label="Line chart of money left after taxes and benefits at each level of yearly pay. The table below has the same numbers.">
      ${grid}${axis}${drops}
      <text class="chart-tick" x="${(PAD.left + width - PAD.right) / 2}" y="${HEIGHT - 6}" text-anchor="middle">Yearly pay before taxes</text>
      <path class="chart-pay" d="M${x(0)},${y(0)}L${x(maxPay)},${y(maxPay)}"/>
      <path class="chart-net" d="${line}"/>
      ${dot(comparison.current, 'is-now')}${dot(comparison.proposed, 'is-new')}
      <line class="chart-cursor" data-cursor y1="${PAD.top}" y2="${HEIGHT - PAD.bottom}" visibility="hidden"/>
    </svg>`;
    tip.hidden = true;
  }

  function hover(event) {
    if (!scale) return;
    const { points } = latest;
    const box = plot.getBoundingClientRect();
    const share = (event.clientX - box.left - PAD.left) / (width - PAD.left - PAD.right);
    const point = points[Math.round(Math.min(Math.max(share, 0), 1) * (points.length - 1))];
    const at = scale.x(point.gross_income);
    const cursor = plot.querySelector('[data-cursor]');
    cursor.setAttribute('x1', at);
    cursor.setAttribute('x2', at);
    cursor.setAttribute('visibility', 'visible');
    const amount = document.createElement('strong');
    amount.textContent = `${dollars(point.net_resources)} left`;
    tip.replaceChildren(amount, `at ${dollars(point.gross_income)} a year`);
    tip.hidden = false;
    tip.style.left = `${Math.min(Math.max(at, tip.offsetWidth / 2), width - tip.offsetWidth / 2)}px`;
  }
  function leave() {
    tip.hidden = true;
    plot.querySelector('[data-cursor]')?.setAttribute('visibility', 'hidden');
  }
  plot.addEventListener('pointermove', hover);
  plot.addEventListener('pointerdown', hover);
  plot.addEventListener('pointerleave', leave);

  // Drawing at the real width keeps the text readable on a phone.
  new ResizeObserver(([entry]) => {
    const next = Math.floor(entry.contentRect.width);
    if (next === width) return;
    width = next;
    draw();
  }).observe(plot);

  return {
    update(profile, comparison) {
      const highest = Math.max(comparison.current.annual_gross_income, comparison.proposed.annual_gross_income);
      const maxPay = Math.max(110000, Math.ceil((highest + 20000) / 10000) * 10000);
      // Very high pay would mean thousands of points for a flat line.
      const step = maxPay > 200000 ? Math.ceil(maxPay / 200 / STEP) * STEP : STEP;
      const points = sweepCliffCurve(profile, 0, maxPay, step);
      latest = { points, comparison, maxPay: points.at(-1).gross_income };
      body.replaceChildren(...points.filter(point => point.gross_income % 10000 === 0).map(point => {
        const row = document.createElement('tr');
        for (const value of [point.gross_income, point.taxes, point.total_benefits, point.net_resources]) {
          const cell = document.createElement('td');
          cell.textContent = dollars(value);
          row.append(cell);
        }
        return row;
      }));
      draw();
    },
  };
}
