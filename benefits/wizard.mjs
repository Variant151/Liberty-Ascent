import { isConnecticutLocation } from './ct-towns.mjs';
import schema from '../specs/questionnaire-data.mjs';
import { activeState, catalog, getAnswer, initialState, recordEntries, removePerson, reviewEntries, setAnswer, statewide, steps } from './state.mjs';
import { known, skipped, valid } from './validation.mjs';
import { buildAnalyticsPayload, saveCalculatorHandoff } from './profile-bridge.mjs';
import { recordAnalyticsEvent, recordAnalyticsSubmission } from './analytics-client.mjs';
import { noticeHelp } from './reporting.mjs';
import { clearOnLeave } from './privacy.mjs';
import { downloadScreenerPdf } from './pdf-export.mjs';
import { renderAgencyPacketWidget } from './agency-packet.mjs';
import { urgentReferrals } from './urgent.mjs';
import { answerLabel, button, element, inputError, questionInput, selectField } from './fields.mjs';
import { afterTopic, firstPage, locate, moneyIds, nextPage, pageEntries, progress, suggestedTopics } from './flow.mjs';
import { headline, summarize } from './summary.mjs';
import { icon } from './icons.mjs';
import { townPicker } from './town-picker.mjs';
import * as progressStore from './progress.mjs';
import * as analytics from './analytics-client.mjs';
import { clearPrefill, savePrefill, toolkitPage } from './prefill.mjs';

const wizard = document.querySelector('#wizard');
const live = document.querySelector('#live-summary');
const layout = document.querySelector('#assessment-layout');
const intro = document.querySelector('#assessment-intro');
const sessionActions = document.querySelector('#session-actions');
const saveToggle = document.querySelector('#save-progress');
const saveStatus = document.querySelector('#save-status');
let state = initialState(schema);
let step = 'start';
let editReturn;
let reviewFocus;
let saved = progressStore.load(schema);
// Pages visited since the page loaded. The browser's history holds only a
// position in this list, never an answer or a question.
let visited = ['start'];
let position = 0;

const personName = index => index === 0 ? 'You' : `Person ${index + 1}`;
const topicName = id => catalog(state).topics.find(topic => topic.id === id)?.label;
const recordSettings = {
  incomeSource: {
    label: 'Income sources', singular: 'income source',
    help: 'Add each payment source once, using an approximate amount before deductions. Add a separate entry when a person receives a second payment from the same source.',
    assignment: 'Whose income is this?', unassigned: 'Leave unassigned',
  },
  benefit: {
    label: 'Existing benefits', singular: 'benefit',
    help: 'Add programs you already receive, applied to, or received in the past. Include only the details you want to share.',
    assignment: 'Who is this benefit for?', unassigned: 'Household or unassigned',
  },
  vehicle: {
    label: 'Vehicles', singular: 'vehicle',
    help: 'Add an anonymous entry for each vehicle you want to include. Leave out registration details.',
  },
};

function link(label, url) {
  const node = element('a', label);
  node.href = url;
  // Answers live only in this page, so open other pages beside it.
  if (!url.startsWith('tel:')) {
    node.target = '_blank';
    node.rel = 'noopener noreferrer';
  }
  return node;
}

function actions(...buttons) {
  const node = element('div', null, 'assessment-actions step-actions');
  node.append(...buttons);
  wizard.append(node);
}

function focusHeading() {
  const node = wizard.querySelector('h2');
  node.focus({ preventScroll: true });
  const top = layout.getBoundingClientRect().top;
  if (top < 0) layout.scrollIntoView({ block: 'start' });
}

function show(key, focus = true) {
  step = key;
  render(focus);
}

function go(key, focus = true) {
  visited = [...visited.slice(0, position + 1), key];
  position += 1;
  history.pushState({ assessment: position }, '');
  show(key, focus);
  keep();
}

window.addEventListener('popstate', event => {
  const target = event.state?.assessment ?? 0;
  if (target >= visited.length) return;
  position = target;
  editReturn = undefined;
  show(visited[target]);
});

function back() {
  if (position > 0) history.back();
}

function next(shown) {
  if (editReturn) {
    const key = editReturn;
    editReturn = undefined;
    reviewFocus = key;
    go('review');
    [...wizard.querySelectorAll('[data-edit]')].find(control => control.dataset.edit === key)?.focus();
    return;
  }
  const target = nextPage(state, step, shown);
  // Quick is short enough to skip the review; results link back to it.
  go(target === 'review' && state.mode === 'quick' ? 'results' : target);
}

function keep() {
  if (saveToggle.checked && step !== 'start' && !progressStore.save(state, step)) {
    saveToggle.checked = false;
    saveStatus.textContent = 'This browser would not save your answers.';
  }
}

function clear(focus = true) {
  state = initialState(schema);
  editReturn = undefined;
  visited = ['start'];
  position = 0;
  analytics.resetAnalyticsRun?.();
  show('start', focus);
}

function forgetEverything() {
  progressStore.forget();
  clearPrefill();
  saved = undefined;
  saveToggle.checked = false;
  saveStatus.textContent = '';
}

function heading(label, context) {
  if (context) wizard.append(element('p', context, 'assessment-context'));
  const node = element('h2', label);
  node.tabIndex = -1;
  node.id = 'step-title';
  wizard.append(node);
  return node;
}

function begin(mode) {
  state.mode = mode;
  recordAnalyticsEvent({ source: 'questionnaire', eventType: 'assessment_started', assessmentMode: mode });
  go(firstPage(state));
}

function renderResume() {
  const { state: previous, page, savedAt } = saved;
  const card = element('div', null, 'resume-card');
  const when = new Date(savedAt).toLocaleDateString('en-US', { month: 'long', day: 'numeric' });
  const copy = element('div');
  copy.append(element('h3', 'Pick up where you left off'), element('p', `You saved your place on this device on ${when}.`));
  card.append(copy, button('Continue', () => {
    state = previous;
    saved = undefined;
    saveToggle.checked = true;
    go(['review', 'results'].includes(page) || locate(state, page) ? page : 'review');
  }, 'dark'), button('Delete saved answers', () => {
    forgetEverything();
    show('start');
  }, 'text'));
  wizard.append(card);
}

function renderStart() {
  heading('How much time do you have?');
  if (saved) renderResume();
  wizard.append(element('p', 'Everyone starts with the same five short steps and gets results. You can stop there or keep going for a closer look.'));
  const options = [
    ['quick', 'Quick', 'About 5 minutes', 'Five short steps, then your likely programs with estimated amounts.'],
    ['full', 'Full', 'About 15 minutes', 'Adds the main questions on topics you choose, such as housing, health or work.'],
    ['deep', 'Deep', '30 to 40 minutes', 'Every question we have on the topics you choose. Best with bills and pay stubs nearby.'],
  ];
  const modes = element('ul', null, 'assessment-modes');
  for (const [mode, label, duration, description] of options) {
    const item = element('li', null, mode === 'quick' ? 'recommended' : null);
    const text = element('p', description);
    text.id = `description-${mode}`;
    const control = button(`Start ${label}`, () => begin(mode), mode === 'quick' ? 'dark' : 'outline');
    control.setAttribute('aria-describedby', text.id);
    item.append(element('h3', label), element('span', duration, 'mode-duration-badge'), text, control);
    modes.append(item);
  }
  wizard.append(modes);
}

const urgentIcons = { food: 'food', housing: 'home', utilities: 'heat', danger: 'alert', no: 'check' };

function renderUrgent({ entries: [entry] }) {
  heading(entry.question.label);
  wizard.append(element('p', 'If you do, we will show you who to call before anything else.'));
  const list = element('div', null, 'tile-grid');
  list.setAttribute('role', 'group');
  list.setAttribute('aria-labelledby', 'step-title');
  const panel = urgentPanel();
  const tiles = Object.entries(entry.question.options).map(([value, label]) => {
    const tile = element('button', null, 'tile');
    tile.type = 'button';
    tile.append(icon(urgentIcons[value]), element('span', label));
    tile.addEventListener('click', () => {
      setAnswer(state, entry, value);
      update();
      if (value === 'no') next();
    });
    list.append(tile);
    return { tile, value };
  });
  const update = () => {
    const answer = getAnswer(state, entry);
    for (const { tile, value } of tiles) tile.setAttribute('aria-pressed', String(value === answer));
    renderReferrals(panel, urgentReferrals(state));
  };
  update();
  wizard.insertBefore(list, panel);
  actions(button('Back', back), button('Continue', () => {
    if (getAnswer(state, entry) === undefined) setAnswer(state, entry, skipped);
    next();
  }, 'dark'));
}

function renderRegion({ entries: [entry] }) {
  heading(entry.question.label);
  wizard.append(element('p', 'Rules are the same statewide. Your town sets the child care rates and local offices we use.'));
  const answer = getAnswer(state, entry);
  const picker = townPicker(answer === statewide ? undefined : answer);
  const error = element('p', null, 'assessment-error');
  error.id = 'region-error';
  error.setAttribute('role', 'alert');
  picker.input.setAttribute('aria-describedby', error.id);
  wizard.append(picker.node, error);
  picker.input.addEventListener('input', () => {
    error.textContent = '';
    picker.input.removeAttribute('aria-invalid');
  });
  const save = value => {
    setAnswer(state, entry, value);
    next();
  };
  actions(button('Back', back), button('Skip my town', () => save(statewide), 'text'), button('Continue', () => {
    const value = picker.read();
    if (value) return save(value);
    error.textContent = picker.input.value.trim()
      ? 'Choose a Connecticut town from the list, or skip your town.'
      : 'Enter your town, or skip it to use statewide rules.';
    picker.input.setAttribute('aria-invalid', 'true');
    picker.input.focus();
  }, 'dark'));
}

const needs = {
  food: ['food', 'Buying food', 'SNAP and WIC'],
  coverage: ['health', 'Health coverage', 'HUSKY Health and Covered CT'],
  heat: ['heat', 'Heating costs', 'Energy assistance'],
  care: ['child', 'Child care', 'Care 4 Kids'],
  notice: ['notice', 'A letter or notice', 'Understand it or appeal'],
};

function renderNeeds({ entries }) {
  heading('What would help right now?');
  wizard.append(element('p', 'Choose all that apply. We check every major program either way.'));
  const list = element('div', null, 'tile-grid');
  list.setAttribute('role', 'group');
  list.setAttribute('aria-labelledby', 'step-title');
  for (const entry of entries) {
    const [picture, label, hint] = needs[entry.key];
    const tile = element('button', null, 'tile');
    const copy = element('span', label);
    copy.append(element('small', hint));
    tile.type = 'button';
    tile.append(icon(picture), copy);
    tile.setAttribute('aria-pressed', String(getAnswer(state, entry) === 'yes'));
    tile.addEventListener('click', () => {
      const on = tile.getAttribute('aria-pressed') !== 'true';
      tile.setAttribute('aria-pressed', String(on));
      setAnswer(state, entry, on ? 'yes' : 'no');
      renderLive();
    });
    list.append(tile);
  }
  wizard.append(list);
  actions(button('Back', back), button('Continue', () => {
    for (const entry of entries) if (getAnswer(state, entry) !== 'yes') setAnswer(state, entry, 'no');
    next();
  }, 'dark'));
}

function renderTopics() {
  heading('What should we look at more closely?');
  wizard.append(element('p', 'You can already see your results. Each topic you add makes them more specific. We picked a few based on your answers.'));
  if (!state.topics.length) state.topics = suggestedTopics(state);
  const fields = element('fieldset', null, 'topic-chooser');
  fields.append(element('legend', 'Assessment topics', 'sr-only'));
  const grid = element('div', null, 'assessment-choices topic-grid');
  const choices = catalog(state).topics.map(({ id, label, description }) => {
    const row = element('label', null, 'assessment-choice');
    const input = element('input');
    input.type = 'checkbox';
    input.autocomplete = 'off';
    input.checked = state.topics.includes(id);
    const copy = element('span', label);
    copy.id = `topic-label-${id}`;
    input.setAttribute('aria-labelledby', copy.id);
    row.append(input, copy);
    if (description) {
      const hint = element('small', description);
      hint.id = `topic-description-${id}`;
      input.setAttribute('aria-describedby', hint.id);
      row.append(hint);
    }
    grid.append(row);
    return { input, id };
  });
  const shortcuts = element('div', null, 'assessment-actions');
  const setAll = checked => () => { for (const { input } of choices) input.checked = checked; };
  shortcuts.append(button('Select all topics', setAll(true), 'text'), button('Clear topics', setAll(false), 'text'));
  fields.append(shortcuts, grid);
  wizard.append(fields);
  actions(button('Back', back), button('See my results now', () => go('results'), 'text'), button('Continue', () => {
    state.topics = choices.filter(({ input }) => input.checked).map(({ id }) => id);
    next();
  }, 'dark'));
}

const ageLabels = { adult: 'Adult', '65plus': 'Adult 65 or older', teen: 'Teen, 13 to 17', child: 'Child, 5 to 12', under5: 'Child under 5' };

const ownLabels = { age: 'How old are you?', pregnancy: 'Are you pregnant, breastfeeding, or recently postpartum?' };

function renderMembers() {
  heading('Who lives with you?');
  wizard.append(element('p', 'Start with yourself, then add everyone in your home with one tap. No names needed.'));
  const list = element('ul', null, 'assessment-members');
  state.people.forEach((person, index) => {
    const row = element('li', null, 'member-card');
    const title = element('div', null, 'member-title');
    title.append(element('h3', personName(index)));
    if (index > 0) title.append(button('Remove', () => {
      removePerson(state, index);
      show('members', false);
      wizard.querySelector('.member-add button').focus();
    }, 'text'));
    title.querySelector('button')?.setAttribute('aria-label', `Remove person ${index + 1}`);
    const fields = element('div', null, 'member-fields');
    row.append(title, fields);
    list.append(row);
    const page = () => (locate(state, 'members')?.unit.entries ?? []).filter(entry => entry.index === index &&
      (entry.question.id !== 'pregnancy' || ['teen', 'adult'].includes(person.age)))
      .map(entry => index === 0 && ownLabels[entry.question.id]
        ? { ...entry, question: { ...entry.question, label: ownLabels[entry.question.id] } } : entry);
    questionList(fields, page);
  });
  const add = element('div', null, 'member-add');
  add.setAttribute('role', 'group');
  add.setAttribute('aria-label', 'Add someone');
  for (const [age, label] of Object.entries(ageLabels)) {
    add.append(button(`+ ${label}`, () => {
      state.people.push({ age });
      show('members', false);
      const card = wizard.querySelector('.assessment-members li:last-child');
      card.querySelector('input:checked, input, select')?.focus({ preventScroll: true });
      card.scrollIntoView({ block: 'nearest' });
    }));
  }
  wizard.append(list, add);
  actions(button('Back', back), button('Continue', () => {
    if (known(state.people[0].age) || wizard.dataset.ageAsked) {
      delete wizard.dataset.ageAsked;
      next();
      return;
    }
    // Ask once. A second press moves on without an age.
    wizard.dataset.ageAsked = 'true';
    const note = wizard.querySelector('.member-card .assessment-error');
    note.textContent = 'Your age group makes the estimate more accurate. Choose one, or press Continue again to skip it.';
    wizard.querySelector('.member-card input').focus();
  }, 'dark'));
}

function urgentPanel() {
  const panel = element('div');
  panel.setAttribute('aria-live', 'polite');
  panel.setAttribute('aria-atomic', 'true');
  wizard.append(panel);
  return panel;
}

function renderReferrals(panel, referrals) {
  const previous = [...panel.querySelectorAll('a')];
  if (previous.length === referrals.length && referrals.every(({ label, url }, index) =>
    previous[index].textContent === label && previous[index].getAttribute('href') === url)) return;
  panel.replaceChildren();
  panel.classList.toggle('urgent', referrals.length > 0);
  if (!referrals.length) return;
  const list = element('ul');
  for (const { label, url } of referrals) {
    const item = element('li');
    item.append(link(label, url));
    list.append(item);
  }
  panel.append(element('strong', 'Get help now'), list);
}

function showError(field, error, message = '') {
  error.textContent = message;
  for (const input of field.node.querySelectorAll('input, select')) {
    if (message) input.setAttribute('aria-invalid', 'true');
    else input.removeAttribute('aria-invalid');
  }
}

function fieldError(field, id, help) {
  const error = element('p', null, 'assessment-error');
  error.id = `error-${id.replaceAll(':', '-')}`;
  error.setAttribute('role', 'alert');
  const description = [help?.id, error.id].filter(Boolean).join(' ');
  for (const input of field.node.querySelectorAll('input, select')) input.setAttribute('aria-describedby', description);
  return error;
}

function fieldHelp(question, id) {
  if (!question.help || question.help === 'You can skip this question.') return undefined;
  const help = element('p', question.help, 'assessment-hint');
  help.id = `help-${id.replaceAll(':', '-')}`;
  return help;
}

/**
 * Renders a set of questions and keeps it in step with the answers: each valid
 * change is stored right away, and follow-ups appear or go as they apply.
 */
function questionList(container, visible, onChange = () => {}) {
  const fields = new Map();
  function reconcile() {
    const current = visible();
    const keys = new Set(current.map(({ key }) => key));
    for (const [key, { wrapper }] of fields) {
      if (keys.has(key)) continue;
      wrapper.remove();
      fields.delete(key);
    }
    current.forEach((entry, place) => {
      let field = fields.get(entry.key);
      if (!field) {
        const widget = questionInput(entry.question, getAnswer(state, entry));
        const help = fieldHelp(entry.question, entry.key);
        const error = fieldError(widget, entry.key, help);
        const wrapper = element('div', null, 'question-block');
        wrapper.append(widget.node, error);
        if (help) widget.node.querySelector('legend, label > span, span')?.after(help);
        field = { widget, wrapper, error, entry };
        fields.set(entry.key, field);
        widget.node.addEventListener('input', () => showError(widget, error));
        widget.node.addEventListener('change', () => {
          if (!setAnswer(state, entry, widget.read())) return;
          reconcile();
          renderLive();
          onChange();
        });
      }
      if (container.children[place] !== field.wrapper) container.insertBefore(field.wrapper, container.children[place] ?? null);
    });
  }
  reconcile();
  return {
    keys: () => [...fields.keys()],
    save() {
      for (const { widget, error, entry } of visible().map(({ key }) => fields.get(key))) {
        if (setAnswer(state, entry, widget.read())) continue;
        showError(widget, error, inputError(entry.question));
        widget.focus();
        return false;
      }
      return true;
    },
  };
}

function renderQuestions({ unit, anchor }) {
  const { index, topic } = unit;
  const who = index === undefined ? undefined : index === 0 ? 'About you. Here, “this person” means you.' : `About ${personName(index).toLowerCase()}`;
  heading(topic ? topicName(topic) : 'A few more details', state.people.length > 1 ? who : undefined);
  const container = element('div', null, 'question-list');
  wizard.append(container);
  const panel = urgentPanel();
  const refer = () => renderReferrals(panel, urgentReferrals(state));
  const shown = new Set(pageEntries(unit, anchor, { limit: editReturn ? 1 : undefined }).map(({ key }) => key));
  const list = questionList(container, () => {
    const current = locate(state, anchor)?.unit;
    return current ? pageEntries(current, anchor, { shown }) : [];
  }, refer);
  refer();
  const controls = [button('Back', back)];
  if (topic && !editReturn) controls.push(button('Skip the rest of this topic', () => go(afterTopic(state, step)), 'text'));
  actions(...controls, button('Continue', () => {
    if (list.save()) next(list.keys());
  }, 'dark'));
}

function renderMoney() {
  heading('What does your household live on?');
  wizard.append(element('p', 'Income is what most programs look at first. These answers turn your matches into dollar estimates.'));
  const container = element('div', null, 'question-list');
  wizard.append(container);
  const list = questionList(container, () => locate(state, 'money')?.unit.entries ?? []);
  actions(button('Back', back), button('Continue', () => {
    if (list.save()) next();
  }, 'dark'));
}

function renderRecords(scope) {
  const settings = recordSettings[scope];
  const rows = state.records[scope];
  const list = element('div', null, 'assessment-records');
  const records = [];
  heading(settings.label);
  wizard.append(element('p', settings.help), list);
  const add = button(`Add ${settings.singular}`, () => {
    rows.push({ answers: {}, ...(scope === 'incomeSource' && state.people.length === 1 ? { person: 0 } : {}) });
    const card = appendCard(rows.length - 1, true);
    card.querySelector('summary').focus();
  });
  wizard.append(add);

  function removeRecord(index) {
    rows.splice(index, 1);
    render();
    renderLive();
    wizard.querySelector(':scope > button').focus();
  }

  function appendCard(index, open) {
    const row = rows[index];
    const card = element('details', null, 'assessment-details');
    const label = `${settings.singular[0].toUpperCase()}${settings.singular.slice(1)} ${index + 1}`;
    card.append(element('summary', label));
    card.open = open;
    if (settings.assignment) {
      const options = Object.fromEntries(state.people.map((_, index) => [index, personName(index)]));
      const member = selectField(settings.assignment, options, row.person, settings.unassigned);
      member.input.addEventListener('change', () => {
        row.person = member.input.value === '' ? undefined : Number(member.input.value);
        reconcile();
        renderLive();
      });
      card.append(member.wrapper);
    }
    const content = element('div', null, 'record-fields');
    card.append(content, button(`Remove ${label.toLowerCase()}`, () => removeRecord(index), 'text'));
    list.append(card);
    const fields = new Map();

    function reconcile() {
      const visible = recordEntries(state, scope, index);
      const keys = new Set(visible.map(({ key }) => key));
      for (const [key, { wrapper }] of fields) {
        if (!keys.has(key)) {
          wrapper.remove();
          fields.delete(key);
        }
      }
      for (const [position, entry] of visible.entries()) {
        let field = fields.get(entry.key);
        if (!field) {
          const widget = questionInput(entry.question, getAnswer(state, entry));
          const help = fieldHelp(entry.question, entry.key);
          const error = fieldError(widget, entry.key, help);
          const wrapper = element('div', null, 'record-field');
          if (help) wrapper.append(help);
          wrapper.append(widget.node, error);
          field = { widget, wrapper, error, entry };
          fields.set(entry.key, field);
          widget.node.addEventListener('input', () => showError(widget, error));
          widget.node.addEventListener('change', () => {
            const value = widget.read();
            if (valid(entry.question, value)) {
              setAnswer(state, entry, value);
              reconcile();
              renderLive();
            }
          });
        }
        if (content.children[position] !== field.wrapper) {
          content.insertBefore(field.wrapper, content.children[position] ?? null);
        }
      }
    }

    function save() {
      for (const entry of recordEntries(state, scope, index)) {
        const { widget, error } = fields.get(entry.key);
        if (!setAnswer(state, entry, widget.read())) {
          card.open = true;
          showError(widget, error, inputError(entry.question));
          widget.focus();
          return false;
        }
      }
      return true;
    }

    reconcile();
    records.push({ save });
    return card;
  }

  rows.forEach((_, index) => {
    const editing = editReturn?.startsWith(`${scope}:${index}:`);
    const card = appendCard(index, editing || (!editReturn && index === 0));
    if (editing) card.dataset.editingRecord = 'true';
  });
  actions(button('Back', back), button('Continue', () => {
    if (records.every(record => record.save())) next();
  }, 'dark'));
}

function edit(key, returnKey = key) {
  editReturn = returnKey;
  go(key);
}

function reviewRow(entry) {
  const { question, index, key, recordIndex } = entry;
  const prefix = recordIndex != null ? `${recordSettings[question.scope].label} ${recordIndex + 1}. `
    : index != null ? `${personName(index)}. ` : '';
  const editKey = recordIndex != null ? `${question.scope}-records` : key;
  const row = element('li');
  const text = element('div');
  text.append(element('span', `${prefix}${question.label}`, 'review-question'),
    element('strong', answerLabel(question, getAnswer(state, entry))));
  const control = button('Edit', () => edit(editKey, key), 'text');
  control.dataset.edit = key;
  control.setAttribute('aria-label', `Edit ${prefix}${question.label}`);
  row.append(text, control);
  return row;
}

function renderReview() {
  heading('Review your answers');
  wizard.append(element('p', 'Change anything that looks off. Skipped questions are fine.'));
  const groups = new Map();
  for (const entry of reviewEntries(state)) {
    const label = topicName(entry.question.topic) ?? 'Household and immediate needs';
    if (!groups.has(label)) groups.set(label, []);
    groups.get(label).push(entry);
  }

  for (const [label, entries] of groups) {
    const list = element('ul', null, 'assessment-review');
    list.append(...entries.map(reviewRow));
    if (groups.size === 1) {
      wizard.append(list);
    } else {
      const details = element('details', null, 'assessment-details');
      const count = entries.filter(entry => known(getAnswer(state, entry))).length;
      details.append(element('summary', `${label} (${count} answered)`), list);
      const groupHasReturn = entries.some(entry => entry.key === reviewFocus);
      details.open = groupHasReturn || label === 'Household and immediate needs';
      wizard.append(details);
    }
  }

  const controls = [button('Back', back)];
  const stepKeys = new Set(steps(state).map(({ key }) => key));
  if (isConnecticutLocation(state.answers.region)) {
    if (state.mode !== 'quick') controls.push(button('Edit topics', () => go('topics')));
    controls.push(button('Edit household members', () => edit('members')));
    for (const [scope, settings] of Object.entries(recordSettings)) {
      if (stepKeys.has(`${scope}-records`)) {
        controls.push(button(`Edit ${settings.label.toLowerCase()}`, () => edit(`${scope}-records`)));
      }
    }
  }
  actions(...controls, button('See results', () => go('results'), 'dark'));
}

const programIcons = { snap: 'food', husky: 'health', wic: 'child', ceap: 'heat', care4kids: 'child', eitc: 'tax' };

function resultLinks(row) {
  const links = element('ul', null, 'result-links');
  const addLink = (label, url) => {
    const item = element('li');
    item.append(link(label, url));
    links.append(item);
  };
  const resource = window.CT_RESOURCE_RECORDS.find(record => record.id === row.resource);
  if (resource && resource.url !== row.source) addLink(resource.name, resource.url);
  const form = window.CT_FORM_RECORDS.find(record => record.id === row.form);
  if (form) addLink(form.title, form.officialUrl);
  return links;
}

function renderResult(row, { compact = false } = {}) {
  const article = element('article', null, `assessment-result${compact ? ' compact' : ''}`);
  const title = element('div', null, 'assessment-result-title');
  if (programIcons[row.id] && !compact) {
    const badge = element('span', null, 'result-icon');
    badge.append(icon(programIcons[row.id]));
    title.append(badge);
  }
  const name = element('div');
  name.append(element('h4', row.name));
  if (row.about) name.append(element('p', row.about));
  title.append(name);
  if (row.value && !compact) {
    const value = element('p', null, 'result-value');
    value.append(element('strong', row.value.amount), element('span', row.value.note));
    title.append(value);
  }
  article.append(title);
  const { calcResult } = row;
  if (calcResult?.status === 'near_cliff') {
    article.append(element('p', 'Your income is close to the limit for this program, so ask before your pay changes.', 'calc-cliff-note'));
  }
  if (compact && calcResult) article.append(element('p', `Why: ${calcResult.tier_label}.`));
  for (const line of [...row.matchesText, ...row.existingText]) article.append(element('p', line));

  const more = element('details', null, 'result-more');
  more.append(element('summary', 'What to prepare and confirm'));
  if (row.documents) more.append(element('p', row.documents));
  if (row.missing.length) {
    const missing = element('ul');
    for (const fact of row.missing) missing.append(element('li', fact));
    more.append(element('p', 'The agency will still confirm:', 'result-label'), missing);
  }
  if (calcResult && !compact) {
    more.append(element('p', 'How we estimated this:', 'result-label'), element('p', `${calcResult.tier_label}. ${calcResult.notes}`));
  }
  const links = resultLinks(row);
  if (links.children.length) more.append(links);

  const apply = link(row.kind === 'referral' ? 'Visit the official page' : 'How to apply', row.source);
  apply.className = `button ${compact || row.kind === 'referral' ? 'button-outline' : 'button-dark'}`;
  apply.setAttribute('aria-label', `${apply.textContent}: ${row.name}`);
  const foot = element('div', null, 'result-foot');
  foot.append(apply, more);
  article.append(foot);
  return article;
}

function resultGroup(title, description, rows, options) {
  if (!rows.length) return;
  const section = element('section', null, 'match-group');
  section.append(element('h3', title), element('p', description), ...rows.map(row => renderResult(row, options)));
  wizard.append(section);
}

function renderNotice(snapshot, outside) {
  const dssNotice = !outside && (!known(snapshot.answers.G002) || snapshot.answers.G002 === 'dss');
  const help = element('div', null, 'notice-assistance');
  const appeal = window.CT_FORM_RECORDS.find(record => record.id === 'dss-fair-hearing');
  const tools = element('ul');
  for (const node of [
    link('Open the notice and appeal tools', 'index.html#understand'),
    dssNotice && appeal?.prepForm && link('Prepare a hearing letter for a DSS notice', `index.html?form=${encodeURIComponent(appeal.prepForm)}#prepare-response`),
  ].filter(Boolean)) {
    const item = element('li');
    item.append(node);
    tools.append(item);
  }
  help.append(element('h3', 'Help with a benefits notice'), element('p', 'Follow the dates and instructions printed on your notice.'), tools);
  wizard.append(help);
}

function renderHeadline(summary) {
  const { calculation, groups } = summary;
  const total = headline(summary);
  const box = element('section', null, 'result-headline');
  box.setAttribute('aria-label', 'Your estimate');
  if (total) {
    box.append(
      element('p', `${total.count} likely ${total.count === 1 ? 'match' : 'matches'}`, 'headline-count'),
      element('p', total.amount || 'Free or low-cost health coverage', 'headline-amount'),
      element('p', `${total.amount ? `in estimated help${summary.health ? ', plus health coverage' : ''}. ` : ''}Agencies make the final decision.`),
    );
  } else if (calculation) {
    box.append(element('p', 'No strong matches at this income', 'headline-amount'),
      element('p', 'Limits change with household size and expenses. The programs and local help below are still worth a call.'));
  } else {
    box.append(element('p', `${groups.explore.length} ${groups.explore.length === 1 ? 'program' : 'programs'} to ask about`, 'headline-amount'),
      element('p', 'Add your household income to see estimated amounts.'));
    box.append(button('Add income', () => go('money'), 'light'));
  }
  if (summary.adults > 2) {
    box.append(element('p', 'This estimate treats everyone in your home as one household. Some programs count grown relatives or roommates separately, so ask when you apply.', 'headline-note'));
  }
  wizard.append(box);
}

function renderDeeper() {
  if (state.mode === 'deep') return;
  const deeper = element('section', null, 'deeper-card');
  const quick = state.mode === 'quick';
  const copy = element('div');
  copy.append(element('h3', quick ? 'Want a closer look?' : 'Go further on your topics'),
    element('p', quick ? 'Choose topics such as housing, health or work. Your answers so far carry over.' : 'Answer the remaining questions on the topics you chose. Your answers so far carry over.'));
  deeper.append(copy, button(quick ? 'Add topics' : 'Switch to Deep', () => {
    state.mode = quick ? 'full' : 'deep';
    go('topics');
  }));
  wizard.append(deeper);
}

function renderFinances({ calculation }) {
  const details = element('details', null, 'assessment-details');
  const box = element('div', null, 'calc-summary-banner');
  const usd = n => `$${Math.round(Number(n) || 0).toLocaleString('en-US')}`;
  const grid = element('div', null, 'calc-kpi-grid');
  for (const [label, value, note] of [
    ['Yearly income before taxes', usd(calculation.annual_gross_income), `${calculation.pct_fpl}% of the federal poverty level`],
    ['Estimated taxes', usd(calculation.estimated_taxes_annual), 'Payroll, federal and Connecticut'],
    ['Estimated benefits', `${usd(calculation.total_benefits_annual)} a year`, 'Includes the value of health coverage'],
    ['After taxes and benefits', `${usd(calculation.net_resources_annual)} a year`, 'Includes the value of health coverage'],
  ]) {
    const card = element('div', null, 'calc-kpi');
    card.append(element('span', label, 'calc-kpi-label'), element('strong', value, 'calc-kpi-value'), element('span', note, 'calc-kpi-sub'));
    grid.append(card);
  }
  box.append(grid);
  details.append(element('summary', 'See the full household picture'), box);
  wizard.append(details);
}

function renderResults() {
  heading('Your results');
  const snapshot = activeState(state);
  const outside = !isConnecticutLocation(snapshot.answers.region);
  const notice = noticeHelp(snapshot);
  const urgent = urgentReferrals(state);
  renderReferrals(urgentPanel(), urgent);
  if (outside) {
    const info = element('p', 'This assessment covers Connecticut. ');
    info.append(link('Find local services through 211', 'https://www.211.org/'));
    wizard.append(info);
    if (notice) renderNotice(snapshot, outside);
    actions(button('Back', back), button('Add my Connecticut town', () => go('region'), 'dark'));
    return;
  }

  const summary = summarize(state, snapshot);
  const { rows, groups, profile, meta, calculation, comparison } = summary;
  summary.adults = snapshot.people.filter(person => Number.isInteger(person.P005) ? person.P005 >= 18
    : !['under5', 'child', 'teen'].includes(person.age)).length;
  recordAnalyticsEvent({ source: 'questionnaire', eventType: 'assessment_completed', assessmentMode: state.mode, ctRegion: profile.region, metadata: { topics_count: (snapshot.topics || []).length, income_reported: meta.income_reported } });
  if (calculation && comparison) {
    recordAnalyticsSubmission({
      ...buildAnalyticsPayload({ profile, comparison, source: 'questionnaire', scenarioLabel: `Screener (${state.mode})` }),
      assessment_mode: state.mode,
      topics: snapshot.topics || [],
    });
  }

  renderHeadline(summary);
  if (notice) renderNotice(snapshot, outside);
  resultGroup('Apply for these first', 'Your answers fit these programs. They are in the order we would start.', groups.matches);
  resultGroup('Worth asking about', 'You asked about these or may fit them. We need more to estimate an amount.', groups.explore);

  const tools = element('section', null, 'next-tools');
  tools.append(element('h3', 'Use your answers'));
  const toolRow = element('div', null, 'assessment-actions');
  if (toolkitPage) toolRow.append(button('Fill in my letters and worksheets', () => {
    savePrefill(state, [...groups.matches, ...groups.explore].map(({ id }) => id));
    window.location.href = `${toolkitPage}?from=questionnaire`;
  }, 'dark'));
  toolRow.append(button('See what a raise would change', () => {
    recordAnalyticsEvent({ source: 'questionnaire', eventType: 'questionnaire_to_calculator_handoff', assessmentMode: state.mode, ctRegion: profile.region });
    saveCalculatorHandoff(profile);
    window.location.href = 'calculator.html?from=questionnaire';
  }), button('Download PDF results', () => {
    recordAnalyticsEvent({ source: 'questionnaire', eventType: 'report_downloaded', assessmentMode: state.mode });
    downloadScreenerPdf({ rows, profile, calculation, comparison, urgent, notice, mode: state.mode });
  }), button('Print results', () => {
    recordAnalyticsEvent({ source: 'questionnaire', eventType: 'report_printed', assessmentMode: state.mode });
    window.print();
  }));
  tools.append(element('p', 'Opening another page passes along only what it needs, in this tab.'), toolRow);
  wizard.append(tools);

  renderDeeper();
  resultGroup('People who can help', 'These services fit what you told us.', groups.referrals);
  if (calculation) {
    renderFinances(summary);
    const packet = element('details', null, 'assessment-details packet-details');
    const packetHost = element('div');
    packet.append(element('summary', 'Prepare for a call or visit to an agency'), packetHost);
    wizard.append(packet);
    renderAgencyPacketWidget(packetHost, () => ({ profile, proposedIncome: profile.annual_gross_income, scenarioLabel: 'Current Eligibility Snapshot' }));
  }
  const rest = [...groups.unlikely, ...groups.other];
  if (rest.length) {
    const alternatives = element('details', null, 'assessment-details other-programs');
    const list = element('div', null, 'other-program-results');
    list.append(...rest.map(row => renderResult(row, { compact: true })));
    alternatives.append(element('summary', 'Other Connecticut programs'), list);
    wizard.append(alternatives);
  }
  actions(button('Back', back), button('Review my answers', () => go('review')));
}

/** The running summary beside the questions. */
function renderLive() {
  const visible = !['start', 'review', 'results'].includes(step) && isConnecticutLocation(state.answers.region);
  live.hidden = !visible;
  layout.classList.toggle('with-summary', visible);
  if (!visible) return;
  const summary = summarize(state);
  const total = headline(summary);
  const rows = total ? summary.groups.matches : summary.groups.explore;
  live.replaceChildren(element('h2', 'Your results so far'));
  if (total) {
    live.append(element('p', total.amount || 'Health coverage', 'live-amount'),
      element('p', `estimated across ${total.count} likely ${total.count === 1 ? 'match' : 'matches'}${summary.health && total.amount ? ', plus health coverage' : ''}`));
  } else if (summary.calculation) {
    live.append(element('p', 'No strong matches yet at this income. Keep going to check other help.'));
  } else {
    live.append(element('p', rows.length ? 'Programs to ask about. Amounts appear once you add income.' : 'Programs appear here as you answer.'));
  }
  if (rows.length) {
    const list = element('ul');
    for (const row of rows) {
      const item = element('li');
      item.append(icon(programIcons[row.id] ?? 'check'), element('span', row.name));
      if (row.value && row.id !== 'husky') item.append(element('strong', `${row.value.amount}${row.value.note === 'a month' ? '/mo' : '/yr'}`));
      list.append(item);
    }
    live.append(list);
  }
  if (summary.calculation && !moneyIds.includes(step) && !['money', 'members', 'topics'].includes(step) && !editReturn) {
    live.append(button('See my results now', () => go('results')));
  }
}

function render(focus = false) {
  wizard.replaceChildren();
  delete wizard.dataset.ageAsked;
  wizard.classList.toggle('shows-results', step === 'results');
  sessionActions.hidden = step === 'start';
  intro.hidden = step !== 'start';
  layout.classList.toggle('in-progress', step !== 'start');
  const fixed = { start: renderStart, review: renderReview, results: renderResults };
  let here;
  if (!fixed[step]) {
    // An edited answer can remove the page someone was on.
    here = locate(state, step);
    if (!here) step = 'review';
  }
  if (!['start', 'results'].includes(step)) {
    const { section, step: number, steps: count, fraction } = progress(state, step);
    const meter = element('progress', null, 'assessment-progress');
    meter.value = fraction;
    meter.max = 1;
    meter.setAttribute('aria-hidden', 'true');
    const wrapper = element('div', null, 'progress-row');
    wrapper.append(element('p', `Part ${number} of ${count}: ${section}`, 'assessment-progress-label'), meter);
    wizard.append(wrapper);
  }
  const views = { urgent: renderUrgent, region: renderRegion, needs: renderNeeds, members: renderMembers, money: renderMoney, topics: renderTopics };
  if (fixed[step]) fixed[step]();
  else if (here.unit.scope) renderRecords(here.unit.scope);
  else if (views[here.unit.key]) views[here.unit.key](here.unit);
  else renderQuestions(here);
  renderLive();

  if (focus) {
    focusHeading();
    wizard.querySelector('[data-editing-record] summary')?.focus();
  }
  reviewFocus = undefined;
}

document.querySelector('#reset').addEventListener('click', () => {
  forgetEverything();
  clear();
});
document.querySelector('#exit').addEventListener('click', () => {
  forgetEverything();
  clear(false);
});
saveToggle.addEventListener('change', () => {
  if (saveToggle.checked) {
    keep();
    if (saveToggle.checked) saveStatus.textContent = `Saved on this device for ${progressStore.keepDays} days. Turn this off on a shared device.`;
  } else {
    progressStore.forget();
    saveStatus.textContent = 'Saved copy deleted.';
  }
});
clearOnLeave(() => {
  keep();
  clear(false);
});
window.addEventListener('pageshow', event => {
  if (!event.persisted) return;
  saved = progressStore.load(schema);
  show('start', false);
});
analytics.mountAnalyticsConsent?.(document.querySelector('#analytics-consent'));

// A need chosen on the home page arrives in the fragment, which browsers do not
// send to the server. It is applied once and removed from the address.
const need = new URLSearchParams(location.hash.slice(1)).get('need');
history.replaceState({ assessment: 0 }, '', location.pathname);
if (Object.hasOwn(needs, need)) {
  state.answers[need] = 'yes';
  begin('quick');
} else {
  render();
}
