import { activeState, answersFor, entries, initialState } from './state.mjs';
import { frequencies, skipped, sources, unknown, valid } from './validation.mjs';
import { assess } from './eligibility.mjs';
import { reportRows, reportText } from './reporting.mjs';
import { clearOnLeave, downloadReport } from './privacy.mjs';

const wizard = document.querySelector('#wizard');
let state = initialState();
let step = 'start';
let editing = false;

function element(tag, value) {
  const node = document.createElement(tag);
  if (value != null) node.textContent = value;
  return node;
}

function button(label, action, primary = false) {
  const node = element('button', label);
  node.type = 'button';
  node.className = primary ? 'button button-dark' : 'button button-outline';
  node.addEventListener('click', action);
  return node;
}

function link(label, url) {
  const node = element('a', label);
  node.href = url;
  return node;
}

function actions(...buttons) {
  const node = element('div');
  node.className = 'assessment-actions';
  node.append(...buttons);
  wizard.append(node);
}

function steps() {
  const household = entries(state, 'household');
  const people = state.people.flatMap((_, index) => entries(state, 'person', index));
  const basics = household.filter(({ question }) => question.id !== 'assets');
  const assets = household.filter(({ question }) => question.id === 'assets');
  const ct = state.answers.region === 'ct';
  return [
    { key: 'start' }, ...basics.filter(({ key }) => ct || ['urgent', 'region', 'notice'].includes(key)),
    ...(ct ? [{ key: 'members' }, ...people, ...assets] : []),
    { key: 'review' }, { key: 'results' },
  ];
}

function go(key) {
  step = key;
  render(true);
}

function next() {
  const list = steps();
  go(editing ? 'review' : list[list.findIndex(item => item.key === step) + 1].key);
  editing = false;
}

function back() {
  if (editing) {
    editing = false;
    go('review');
    return;
  }
  const list = steps();
  go(list[list.findIndex(item => item.key === step) - 1].key);
}

function clear() {
  state = initialState();
  editing = false;
  go('start');
}

function heading(label) {
  const node = element('h2', label);
  node.tabIndex = -1;
  wizard.append(node);
}

function renderStart() {
  heading('Choose how much detail to share');
  wizard.append(element('p', 'Quick asks about immediate needs and each person. Detailed also asks about household arrangements, income and expenses.'));
  const start = mode => {
    if (state.mode !== mode) {
      state = initialState();
      state.mode = mode;
    }
    go('urgent');
  };
  actions(button('Quick assessment', () => start('quick'), true),
    button('Detailed assessment', () => start('detailed')));
}

function renderMembers() {
  heading('Who lives with you?');
  wizard.append(element('p', 'Include yourself and anyone living with you, even if they may be counted separately. Use anonymous entries.'));
  const list = element('ol');
  state.people.forEach((_, index) => {
    const label = index === 0 ? 'You' : `Person ${index + 1}`;
    const row = element('li', label);
    if (index > 0) row.append(' ', button(`Remove person ${index + 1}`, () => {
      state.people.splice(index, 1);
      render(true);
    }));
    list.append(row);
  });
  wizard.append(list);
  actions(button('Add person', () => {
    state.people.push({});
    render(true);
  }), button('Back', back), button('Continue', next, true));
}

function select(label, options, value) {
  const wrapper = element('label', label);
  const input = element('select');
  input.append(new Option('Choose', ''));
  for (const [key, name] of Object.entries(options)) input.append(new Option(name, key));
  input.value = value ?? '';
  wrapper.append(input);
  return { wrapper, input };
}

function incomeFields(previous) {
  const option = select('Income information', {
    report: 'Report income', none: 'No income', [unknown]: 'Not sure', [skipped]: 'Prefer to skip',
  }, Array.isArray(previous) ? 'report' : previous);
  const rows = element('div');
  const add = button('Add income source', () => appendRow({}, true));
  function appendRow(row, focus = false) {
    const fieldset = element('fieldset');
    fieldset.append(element('legend', 'Income source'));
    const source = select('Source', sources, row.source);
    const frequency = select('Frequency', frequencies, row.frequency);
    const amountLabel = element('label', 'Amount in dollars per payment');
    const amount = element('input');
    amount.type = 'number';
    amount.min = '0';
    amount.step = '0.01';
    amount.value = row.amount ?? '';
    amountLabel.append(amount);
    fieldset.append(source.wrapper, frequency.wrapper, amountLabel, button('Remove income source', () => {
      fieldset.remove();
      add.focus();
    }));
    fieldset.read = () => ({ source: source.input.value, frequency: frequency.input.value, amount: amount.valueAsNumber });
    rows.append(fieldset);
    if (focus) source.input.focus();
  }
  for (const row of Array.isArray(previous) ? previous : [{}]) appendRow(row);
  const toggle = () => {
    rows.hidden = add.hidden = option.input.value !== 'report';
  };
  option.input.addEventListener('change', toggle);
  toggle();
  wizard.append(option.wrapper, rows, add);
  return () => option.input.value === 'report' ? [...rows.children].map(row => row.read()) : option.input.value || skipped;
}

function choiceFields(question, previous) {
  const field = select(question.label, { ...question.options, [unknown]: 'Not sure', [skipped]: 'Prefer to skip' }, previous);
  wizard.append(field.wrapper);
  return () => field.input.value || skipped;
}

const urgentLinks = {
  food: ['Find food today through Connecticut Foodshare', 'https://www.ctfoodshare.org/'],
  housing: ['Call 2-1-1 for housing help', 'tel:211'],
  utilities: ['Call 2-1-1 for utility assistance', 'tel:211'],
  danger: ['Call 911 if you are in immediate danger', 'tel:911'],
};

function renderUrgent(container, answer) {
  container.replaceChildren();
  if (urgentLinks[answer]) container.append(link(...urgentLinks[answer]));
}

function renderQuestion({ question, index }) {
  const answers = answersFor(state, index);
  heading(index != null ? (index === 0 ? 'About you' : `Person ${index + 1}`) : 'About your household');
  wizard.append(element('p', question.help));
  const read = question.type === 'income' ? incomeFields(answers[question.id]) : choiceFields(question, answers[question.id]);
  if (question.id === 'urgent') {
    const referral = element('div');
    referral.className = 'urgent';
    referral.setAttribute('aria-live', 'polite');
    const update = () => {
      renderUrgent(referral, read());
      referral.classList.toggle('urgent', referral.hasChildNodes());
    };
    wizard.querySelector('select').addEventListener('change', update);
    wizard.append(referral);
    update();
  }
  const error = element('p');
  error.setAttribute('role', 'alert');
  wizard.append(error);
  function save(value) {
    if (!valid(question, value)) {
      error.textContent = 'Enter a source, frequency and nonnegative amount for each income entry, or skip the question.';
      return;
    }
    answers[question.id] = value;
    next();
  }
  actions(button('Back', back), button('Skip', () => save(skipped)), button('Continue', () => save(read()), true));
}

function renderReview() {
  heading('Review your answers');
  for (const { key, question, index } of steps()) {
    if (!question) continue;
    const value = answersFor(state, index)[question.id];
    const description = Array.isArray(value) ? value.map(row =>
      `${sources[row.source]} $ ${row.amount} (${frequencies[row.frequency]})`).join(', ') :
      question.options?.[value] ?? ({ [unknown]: 'Not sure', [skipped]: 'Skipped', none: 'No income' })[value] ?? 'Skipped';
    const person = index == null ? '' : index === 0 ? 'You. ' : `Person ${index + 1}. `;
    const row = element('p', `${person}${question.label} ${description} `);
    row.append(button('Edit', () => {
      editing = true;
      go(key);
    }));
    row.lastChild.setAttribute('aria-label', `Edit ${person}${question.label}`);
    wizard.append(row);
  }
  const controls = [button('Back', back)];
  if (state.answers.region === 'ct') controls.push(button('Edit household members', () => {
    editing = true;
    go('members');
  }));
  actions(...controls, button('See results', next, true));
}

function renderResults() {
  heading('Benefits to explore');
  wizard.append(element('p', 'Use these results to decide where to ask about applying. Agencies determine eligibility.'));
  const outside = state.answers.region !== 'ct';
  const notice = state.answers.notice === 'yes';
  const appeal = window.CT_FORM_RECORDS.find(record => record.id === 'dss-fair-hearing');
  const rows = outside ? [] : reportRows(assess(activeState(state)));
  if (outside) {
    const info = element('p', 'This assessment covers Connecticut. ');
    info.append(link('Find local services through 211', 'https://www.211.org/'));
    wizard.append(info);
  }
  if (urgentLinks[state.answers.urgent]) {
    const referral = element('p');
    renderUrgent(referral, state.answers.urgent);
    wizard.append(referral);
  }
  if (notice) {
    const help = element('p', 'Follow the dates on your notice. ');
    help.append(link('Open the notice and appeal tools', 'index.html#understand'));
    if (appeal?.prepForm) help.append(' · ', link('Prepare a DSS hearing letter', `index.html?form=${encodeURIComponent(appeal.prepForm)}#prepare-response`));
    wizard.append(help);
  }
  for (const row of rows) {
    const article = element('article');
    article.append(element('h3', row.name), element('p', row.statusText));
    for (const match of row.matchesText) article.append(element('p', match));
    if (row.missing.length) article.append(element('p', `Still to confirm — ${row.missing.join('; ')}.`));
    article.append(element('p', `To prepare — ${row.documents}`));
    const links = element('ul');
    const addLink = (label, url) => {
      const item = element('li');
      item.append(link(label, url));
      links.append(item);
    };
    addLink('Official application instructions', row.source);
    const resource = window.CT_RESOURCE_RECORDS.find(record => record.id === row.resource);
    if (resource && resource.url !== row.source) addLink(resource.name, resource.url);
    const form = window.CT_FORM_RECORDS.find(record => record.id === row.form);
    if (form) addLink(form.title, form.officialUrl);
    article.append(links);
    wizard.append(article);
  }
  actions(button('Back to review', back), button('Print results', () => window.print()),
    button('Download results', () => downloadReport(reportText(rows, notice, outside)), true));
}

function render(focus = false) {
  wizard.replaceChildren();
  const list = steps();
  const index = list.findIndex(item => item.key === step);
  const entry = list[index];
  if (index > 0 && step !== 'results') wizard.append(element('p', `Step ${index} of ${list.length - 2}`));
  if (entry.question) renderQuestion(entry);
  else {
    const views = { start: renderStart, members: renderMembers, review: renderReview, results: renderResults };
    views[step]();
  }
  if (focus) wizard.querySelector('h2').focus();
}

document.querySelector('#reset').addEventListener('click', clear);
document.querySelector('#exit').addEventListener('click', clear);
clearOnLeave(clear);
render();
