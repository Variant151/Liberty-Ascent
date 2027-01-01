/** Page controller for toolkit.html. All state stays in this tab (see facts.mjs). */
import { EXPENSES, clearToolkit, emptyToolkit, loadToolkit, saveToolkit } from './facts.mjs';
import { EXISTING_FORMS, TOOLS, TOPICS, buildDocument, enterValue, fieldValue, findTool, toolValues } from './tools.mjs';
import { leadRank } from '../shared/next-steps.mjs';
import { countToolOpen, takeCounted } from '../shared/tool-opens.mjs';
import { byText, shortList } from '../shared/list-view.mjs';
import { renderPreview, toPdf, toText } from './render.mjs';

const $ = selector => document.querySelector(selector);
const listView = $('#toolkit-list');
const toolView = $('#toolkit-tool');
const form = $('#tool-form');
const preview = $('#tool-preview');
const status = $('#tool-status');
const pageTitle = document.title;

let toolkit = loadToolkit();
let topic = 'all';
let current;
let cleared;

const ORIGINS = { screener: 'From your screener answers', calculator: 'From the calculator' };

function element(tag, text, className) {
  const node = document.createElement(tag);
  if (text != null) node.textContent = text;
  if (className) node.className = className;
  return node;
}

function button(label, className, action) {
  const node = element('button', label, className);
  node.type = 'button';
  node.addEventListener('click', action);
  return node;
}

function save() {
  $('#storage-warning').hidden = saveToolkit(toolkit);
}

// ---- List ----

function renderSummary() {
  const origins = Object.values(toolkit.origins);
  const hasDetails = Object.keys(toolkit.facts).length > 0 || Object.keys(toolkit.tools).length > 0;
  const from = [origins.includes('screener') && 'your screener answers', origins.includes('calculator') && 'the calculator'].filter(Boolean);
  $('#prefill-title').textContent = from.length ? 'Your details are filled in' : hasDetails ? 'Your details are saved in this tab' : 'Answer once, use it everywhere';
  $('#prefill-text').textContent = from.length
    ? `We used ${from.join(' and ')}. Check each one before you send anything, and add your name and address the first time you\u2019re asked.`
    : hasDetails
      ? 'Your name, address, and other shared details carry over to every letter and worksheet.'
      : 'Take the screener first and your answers can fill in these letters and worksheets. Or open any of them now, and what you type carries over to the rest.';
  $('#prefill-screener').hidden = origins.includes('screener');
  $('#prefill-clear').hidden = !hasDetails;
  $('#prefill-undo').hidden = !cleared;
}

function card(item, reason) {
  const link = element('a', null, 'tool-card');
  link.href = item.href ?? `#tool=${item.id}`;
  link.append(element('span', `${TOPICS[item.topic]} \u00b7 ${item.kind}`, 'record-category'), element('strong', item.title), element('span', item.summary, 'tool-card-summary'));
  if (reason) link.append(element('span', reason, 'tool-reason'));
  const entry = element('li');
  entry.append(link);
  return entry;
}

const toolSort = $('#sort-tools');
const SORTS = {
  // Within each group, what comes after the screener leads. Then the catalog order holds.
  suggested: (a, b) => a.rank - b.rank || leadRank(a.item.id) - leadRank(b.item.id),
  name: byText(({ item }) => item.title),
  kind: byText(({ item }) => item.kind),
};
const toolList = shortList({ list: $('#tool-cards'), count: $('#tool-count'), create: ({ item, reason }) => card(item, reason), one: 'tool', many: 'tools' });

/** Coming back from a tool keeps the list as it was. A new topic or order starts it over. */
function renderList({ keep = true } = {}) {
  renderSummary();
  const items = [...TOOLS, ...EXISTING_FORMS]
    .filter(item => topic === 'all' || item.topic === topic)
    .map(item => {
      const reason = item.suggest?.(toolkit.facts) ?? '';
      return { item, reason, rank: item.urgent?.(toolkit.facts) ? 0 : reason ? 1 : 2 };
    });
  toolList.show(items.sort(SORTS[toolSort.value]), { keep });
  for (const chip of $('#toolkit-topics').children) chip.setAttribute('aria-pressed', String(chip.dataset.topic === topic));
}

for (const [id, label] of Object.entries({ all: 'All', ...TOPICS })) {
  const chip = button(label, 'topic-chip', () => { topic = id; renderList({ keep: false }); });
  chip.dataset.topic = id;
  $('#toolkit-topics').append(chip);
}

toolSort.addEventListener('change', () => renderList({ keep: false }));

$('#prefill-clear').addEventListener('click', () => {
  cleared = toolkit;
  toolkit = emptyToolkit();
  clearToolkit();
  renderList();
  $('#prefill-status').textContent = 'All your details were cleared from this tab.';
  $('#prefill-undo').focus();
});
$('#prefill-undo').addEventListener('click', () => {
  toolkit = cleared;
  cleared = undefined;
  save();
  renderList();
  $('#prefill-status').textContent = 'Your details are back.';
  $('#prefill-clear').focus();
});

// ---- Fields ----

function setValue(field, value) {
  cleared = undefined;
  enterValue(toolkit, current, field, value);
  save();
  refresh();
}

/** Options are `{ value: label }`, or `[group, { value: label }]` pairs for a grouped list. */
function fillOptions(select, options, empty = 'Choose one') {
  const choices = entries => Object.entries(entries).map(([key, label]) => new Option(label, key));
  const nodes = Array.isArray(options) ? options.map(([label, entries]) => {
    const group = element('optgroup');
    group.label = label;
    group.append(...choices(entries));
    return group;
  }) : choices(options);
  select.replaceChildren(...(empty ? [new Option(empty, '')] : []), ...nodes);
}

/** Some lists depend on another answer, such as the offices in a chosen town. */
const fieldOptions = ({ options }, values) => (typeof options === 'function' ? options(values, toolkit.facts) : options);

function control({ type = 'text', options, rows, placeholder, inputmode, autocomplete, initial, empty }, value, change) {
  const input = element(type === 'textarea' ? 'textarea' : type === 'select' ? 'select' : 'input');
  if (type === 'select') {
    fillOptions(input, options, initial ? '' : empty);
  } else if (type === 'textarea') {
    input.rows = rows ?? 3;
  } else {
    input.type = type === 'money' ? 'text' : type;
  }
  if (type === 'money') input.inputMode = 'decimal';
  if (inputmode) input.inputMode = inputmode;
  if (placeholder) input.placeholder = placeholder;
  input.autocomplete = autocomplete ?? 'off';
  input.value = value || initial || '';
  input.addEventListener('input', () => change(input.value));
  return input;
}

const filledNote = ({ filled = 'Filled in from your details' }) => (typeof filled === 'function' ? filled(toolValues(current, toolkit)) : filled);

function originNote(field) {
  const value = fieldValue(current, field, toolkit);
  if (value == null || value === '' || (Array.isArray(value) && !value.length)) return '';
  if (field.fact) return ORIGINS[toolkit.origins[field.fact]] ?? '';
  // Only say so when the starting value came from the person's own details.
  const typed = Object.hasOwn(toolkit.tools[current.id] ?? {}, field.id);
  return !typed && field.from && JSON.stringify(field.from({}, {})) !== JSON.stringify(value) ? filledNote(field) : '';
}

function rowsControl(field, group) {
  const list = element('div', null, 'tool-rows');
  const rows = () => structuredClone(fieldValue(current, field, toolkit) ?? []);
  const draw = () => {
    list.replaceChildren(...rows().map((row, index) => {
      const line = element('div', null, 'tool-row');
      line.setAttribute('role', 'group');
      line.setAttribute('aria-label', `${field.label}, row ${index + 1}`);
      for (const column of field.columns) {
        const label = element('label', column.label);
        label.append(control(column, row[column.id], value => {
          const next = rows();
          next[index][column.id] = value;
          setValue(field, next);
        }));
        line.append(label);
      }
      const remove = button('Remove', 'text-button', () => {
        setValue(field, rows().filter((_, position) => position !== index));
        draw();
        add.focus();
      });
      remove.setAttribute('aria-label', `Remove row ${index + 1}`);
      line.append(remove);
      return line;
    }));
  };
  const add = button(field.add, 'button button-outline', () => {
    const blank = Object.fromEntries(field.columns.map(column => [column.id, column.initial ?? '']));
    setValue(field, [...rows(), field.nextRow?.(rows()) ?? blank]);
    draw();
    const inputs = [...list.lastElementChild.querySelectorAll('input')];
    (inputs.find(input => !input.value) ?? inputs[0]).focus();
  });
  draw();
  group.append(list, add);
}

function costsControl(field, group) {
  const grid = element('div', null, 'tool-costs');
  const costs = () => ({ ...fieldValue(current, field, toolkit) });
  for (const { key, label } of EXPENSES) {
    const wrapper = element('label', label);
    wrapper.append(control({ type: 'money' }, costs()[key], value => setValue(field, { ...costs(), [key]: value })));
    grid.append(wrapper);
  }
  group.append(grid);
}

function checksControl(field, group) {
  const grid = element('div', null, 'evidence-grid');
  const chosen = () => fieldValue(current, field, toolkit) ?? [];
  for (const [id, label] of Object.entries(field.options)) {
    const input = element('input');
    input.type = 'checkbox';
    input.checked = chosen().includes(id);
    input.addEventListener('change', () => {
      const next = new Set(chosen());
      if (input.checked) next.add(id); else next.delete(id);
      setValue(field, Object.keys(field.options).filter(option => next.has(option)));
    });
    const wrapper = element('label');
    wrapper.append(input, ` ${label}`);
    grid.append(wrapper);
  }
  group.append(grid);
}

function fieldNode(field) {
  const id = `field-${field.id}`;
  const compound = { rows: rowsControl, costs: costsControl, checks: checksControl }[field.type];
  const wrapper = element(compound ? 'fieldset' : 'div', null, `field${field.wide ? ' field-wide' : ''}`);
  wrapper.dataset.field = field.id;
  const described = [];
  const hint = field.hint && element('p', field.hint, 'tool-hint');
  if (hint) { hint.id = `${id}-hint`; described.push(hint.id); }
  const origin = element('p', '', 'tool-origin');
  origin.id = `${id}-origin`;
  described.push(origin.id);

  if (compound) {
    wrapper.append(element('legend', field.label), ...(hint ? [hint] : []), origin);
    compound(field, wrapper);
    wrapper.setAttribute('aria-describedby', described.join(' '));
    return wrapper;
  }
  if (field.type === 'check') {
    const input = element('input');
    input.type = 'checkbox';
    input.id = id;
    input.checked = fieldValue(current, field, toolkit) === true;
    input.addEventListener('change', () => setValue(field, input.checked));
    const label = element('label', null, 'check-label');
    label.append(input, ` ${field.label}`);
    input.setAttribute('aria-describedby', described.join(' '));
    wrapper.append(label, ...(hint ? [hint] : []), origin);
    return wrapper;
  }
  const label = element('label', field.label);
  label.htmlFor = id;
  if (field.optional) label.append(' ', element('span', 'optional', 'optional-label'));
  const options = field.type === 'select' ? fieldOptions(field, toolValues(current, toolkit)) : undefined;
  const input = control({ ...field, options }, fieldValue(current, field, toolkit), value => setValue(field, value));
  input.id = id;
  input.setAttribute('aria-describedby', described.join(' '));
  wrapper.append(label, input, ...(hint ? [hint] : []), origin);
  return wrapper;
}

// ---- One tool ----

function renderSources(values) {
  const sources = typeof current.sources === 'function' ? current.sources(values) : current.sources;
  const unique = [...new Map(sources.map(source => [source[1], source])).values()];
  $('#tool-sources').replaceChildren(...unique.map(([label, url]) => {
    const link = element('a', label);
    link.href = url;
    link.target = '_blank';
    link.rel = 'noreferrer';
    const item = element('li');
    item.append(link);
    return item;
  }));
}

/** Brings a control up to date after another field changed its value or its choices. */
function syncControl(field, wrapper, values) {
  const input = wrapper.querySelector(`#field-${field.id}`);
  if (!input || field.type === 'check') return;
  if (typeof field.options === 'function') {
    const options = fieldOptions(field, values);
    const key = JSON.stringify(options);
    if (wrapper.dataset.options !== key) {
      wrapper.dataset.options = key;
      fillOptions(input, options, field.empty);
      input.value = values[field.id] || '';
    }
  }
  const value = values[field.id] || field.initial || '';
  if (input !== document.activeElement && input.value !== value) input.value = value;
}

/** Updates everything that depends on values without rebuilding inputs, so typing keeps focus. */
function refresh() {
  const values = toolValues(current, toolkit);
  for (const field of current.fields) {
    const wrapper = form.querySelector(`[data-field="${field.id}"]`);
    if (field.when) wrapper.hidden = !field.when(values);
    syncControl(field, wrapper, values);
    wrapper.querySelector('.tool-origin').textContent = originNote(field);
  }
  renderPreview(preview, buildDocument(current, toolkit));
  renderSources(values);
  renderSend(values);
  const next = current.next?.(toolkit.facts);
  $('#tool-next').hidden = !next;
  if (next) {
    $('#tool-next').href = `#tool=${next.tool}`;
    $('#tool-next').textContent = next.label;
  }
  status.textContent = '';
}

/** How to send a letter. The person sends it from their own email, mail or an official site. */
function renderSend(values) {
  const send = current.send?.(values);
  $('#tool-send').hidden = !send;
  if (!send) return;
  $('#tool-send-steps').replaceChildren(...send.steps.map(step => element('li', step)));
  $('#tool-send-links').replaceChildren(...send.links.map(([label, url]) => {
    const link = element('a', label, 'button button-outline');
    link.href = url;
    link.target = '_blank';
    link.rel = 'noreferrer';
    return link;
  }));
  const field = current.fields.find(({ id }) => id === 'recipientEmail');
  const email = String(values.recipientEmail ?? '').trim();
  const ready = (!field?.when || field.when(values)) && /^[^\s@,;?&]+@[^\s@,;?&]+\.[^\s@,;?&]+$/.test(email);
  $('#tool-email').hidden = !ready;
  $('#tool-email-note').hidden = !ready;
  if (ready) {
    // The subject stays general because it can show on a locked phone.
    const body = toText(buildDocument(current, toolkit)).replace(/\n/g, '\r\n');
    $('#tool-email').href = `mailto:${encodeURIComponent(email).replace('%40', '@')}?subject=${encodeURIComponent(current.emailSubject ?? 'Letter about my account')}&body=${encodeURIComponent(body)}`;
  } else $('#tool-email').removeAttribute('href');
}

/** Each tool counts once per visit to this page, and only while the box is checked. */
const counted = new Set([takeCounted()]);
function countOpen() {
  if (!current || !$('#tool-consent').checked || counted.has(current.id)) return;
  counted.add(current.id);
  void countToolOpen(current.id);
}
$('#tool-consent').addEventListener('change', countOpen);

function openTool(tool) {
  current = tool;
  countOpen();
  $('#tool-kind').textContent = `${TOPICS[tool.topic]} \u00b7 ${tool.kind}`;
  $('#tool-title').textContent = tool.title;
  $('#tool-summary').textContent = tool.summary;
  $('#tool-warning').hidden = !tool.warning;
  $('#tool-warning').textContent = tool.warning ?? '';
  form.replaceChildren(...tool.fields.map(fieldNode));
  $('#tool-tips-title').textContent = ['Letter', 'Cover sheet'].includes(tool.kind) ? 'Before you send it' : 'Good to know';
  $('#tool-tips').replaceChildren(...tool.tips.map(tip => element('li', tip)));
  document.title = `${tool.title} | Liberty Ascent`;
  refresh();
}

function route(moveFocus) {
  const tool = findTool(new URLSearchParams(location.hash.slice(1)).get('tool'));
  listView.hidden = Boolean(tool);
  toolView.hidden = !tool;
  if (tool) openTool(tool);
  else {
    current = undefined;
    document.title = pageTitle;
    renderList();
  }
  if (moveFocus) {
    window.scrollTo(0, 0);
    $(tool ? '#tool-title' : '#toolkit-title').focus({ preventScroll: true });
  }
}

form.addEventListener('submit', event => event.preventDefault());

$('#tool-copy').addEventListener('click', async () => {
  try {
    await navigator.clipboard.writeText(toText(buildDocument(current, toolkit)));
    status.textContent = 'Copied.';
  } catch {
    status.textContent = 'Your browser blocked copying. Use Download PDF or Print.';
  }
});

$('#tool-print').addEventListener('click', () => window.print());

function loadScript(src) {
  return new Promise((resolve, reject) => {
    const script = document.createElement('script');
    script.src = src;
    script.onload = resolve;
    script.onerror = () => { script.remove(); reject(new Error(`Could not load ${src}`)); };
    document.head.append(script);
  });
}

$('#tool-pdf').addEventListener('click', async event => {
  const trigger = event.currentTarget;
  const doc = buildDocument(current, toolkit);
  trigger.disabled = true;
  status.textContent = 'Making your PDF\u2026';
  try {
    if (!window.fontkit) await loadScript('vendor/fontkit.umd.min.js');
    if (!window.PDFLib) await loadScript('vendor/pdf-lib.min.js');
    const response = await fetch('vendor/fonts/DejaVuSans.ttf', { credentials: 'same-origin' });
    if (!response.ok) throw new Error('Could not load the PDF font');
    const bytes = await toPdf(doc, { PDFLib: window.PDFLib, fontkit: window.fontkit, fontBytes: await response.arrayBuffer() });
    const url = URL.createObjectURL(new Blob([bytes], { type: 'application/pdf' }));
    const link = element('a');
    link.href = url;
    link.download = `${doc.id}.pdf`;
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    status.textContent = 'Your PDF is ready. Read it through before you send it.';
  } catch {
    status.textContent = 'The PDF couldn\u2019t be made. Try again, or use Print.';
  } finally {
    trigger.disabled = false;
  }
});

window.addEventListener('hashchange', () => route(true));
// Coming back with the browser's Back button can restore an old copy of this page.
window.addEventListener('pageshow', event => {
  if (!event.persisted) return;
  toolkit = loadToolkit();
  route(false);
});
save();
route(false);
