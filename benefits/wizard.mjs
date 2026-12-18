import { isConnecticutLocation } from './ct-towns.mjs';
import schema from '../specs/questionnaire-data.mjs';
import { activeState, catalog, getAnswer, initialState, recordEntries, removePerson, reviewEntries, setAnswer, steps } from './state.mjs';
import { known, skipped, valid } from './validation.mjs';
import { assess } from './eligibility.mjs';
import { buildAnalyticsPayload, evaluateQuestionnaireState, saveCalculatorHandoff } from './profile-bridge.mjs';
import { recordAnalyticsEvent, recordAnalyticsSubmission } from './analytics-client.mjs';
import { noticeHelp, reportRows, reportText } from './reporting.mjs';
import { clearOnLeave } from './privacy.mjs';
import { downloadScreenerPdf } from './pdf-export.mjs';
import { renderAgencyPacketWidget } from './agency-packet.mjs';
import { urgentReferrals } from './urgent.mjs';
import { answerLabel, button, element, inputError, questionInput, selectField } from './fields.mjs';

const wizard = document.querySelector('#wizard');
const sessionActions = document.querySelector('#session-actions');
let state = initialState(schema);
let step = 'start';
let editReturn;
let reviewFocus;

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
  node.scrollIntoView({ block: 'nearest' });
}

function go(key, focus = true) {
  step = key;
  render(focus);
}

function move(direction) {
  if (editReturn) {
    const key = editReturn;
    editReturn = undefined;
    reviewFocus = key;
    go('review');
    [...wizard.querySelectorAll('[data-edit]')].find(control => control.dataset.edit === key)?.focus();
    return;
  }
  const list = steps(state);
  const index = list.findIndex(entry => entry.key === step);
  go(list[index + direction]?.key ?? 'review');
}

function next() { move(1); }
function back() { move(-1); }

function nextTopic(topic) {
  const list = steps(state);
  const remaining = list.slice(list.findIndex(entry => entry.key === step) + 1);
  const nextEntry = remaining.find(entry => {
    const recordScope = entry.key.endsWith('-records') ? entry.key.slice(0, -'-records'.length) : undefined;
    const recordTopic = recordScope && catalog(state).repeatables.find(record => record.scope === recordScope)?.topic;
    return (entry.question?.topic ?? recordTopic) !== topic;
  });
  go(nextEntry?.key ?? 'review');
}


function clear(focus = true) {
  state = initialState(schema);
  editReturn = undefined;
  go('start', focus);
}

function heading(label, context) {
  if (context) wizard.append(element('p', context, 'assessment-context'));
  const node = element('h2', label);
  node.tabIndex = -1;
  wizard.append(node);
  return node;
}

function renderStart() {
  heading('Choose your assessment depth');
  wizard.append(element(
    'p',
    'Take as much or as little time as you have. Every length uses the same 2026–2027 Connecticut benefits engine and gives you program eligibility, estimated dollar values, action steps, and a one-click handoff to the Benefits Cliff Calculator.',
  ));
  const options = [
    [
      'quick',
      'Quick assessment',
      '~5 minutes',
      'Fast overview of immediate needs, household basics, optional estimated income, and instant 2026–2027 Connecticut program matches.',
    ],
    [
      'full',
      'Full assessment',
      '~15 minutes',
      'Choose your topics and add household members, income sources, housing costs, and existing benefits for tailored estimates and referrals.',
    ],
    [
      'deep',
      'Deep assessment',
      '~30–40 minutes',
      'Complete, thorough walkthrough across all 21 Connecticut benefit, tax, housing, healthcare, childcare, legal, and appeal topics.',
    ],
  ];
  const modes = element('ul', null, 'assessment-modes');
  for (const [mode, label, duration, description] of options) {
    const item = element('li');
    const badge = element('span', duration, 'mode-duration-badge');
    const text = element('p', description);
    text.id = `description-${mode}`;
    const control = button(label, () => {
      state.mode = mode;
      recordAnalyticsEvent({ source: 'questionnaire', eventType: 'assessment_started', assessmentMode: mode });
      go('urgent');
    }, mode === 'quick' ? 'dark' : 'outline');
    control.setAttribute('aria-describedby', text.id);
    item.append(badge, control, text);
    modes.append(item);
  }
  wizard.append(modes);
}

function renderTopics() {
  heading('Which topics would you like to explore?');
  wizard.append(element('p', 'Choose the areas you want to cover. Questions will depend on your answers. You can continue with no topics selected.'));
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
    if (description) {
      const hint = element('small', description);
      hint.id = `topic-description-${id}`;
      input.setAttribute('aria-describedby', hint.id);
      row.append(input, copy, hint);
    } else {
      row.append(input, copy);
    }
    grid.append(row);
    return { input, id };
  });
  const shortcuts = element('div', null, 'assessment-actions');
  const selectAll = button('Select all topics', () => {
    for (const { input } of choices) input.checked = true;
  }, 'text');
  const clearAll = button('Clear topics', () => {
    for (const { input } of choices) input.checked = false;
  }, 'text');
  shortcuts.append(selectAll, clearAll);
  fields.append(shortcuts, grid);
  wizard.append(fields);
  actions(button('Back', back), button('Continue', () => {
    state.topics = choices.filter(({ input }) => input.checked).map(({ id }) => id);
    next();
  }, 'dark'));
}

function renderMembers() {
  heading('Who lives with you?');
  wizard.append(element('p', 'Include yourself and anyone living with you. Programs may count people differently. Use anonymous entries for each person.'));
  const list = element('ul', null, 'assessment-members');
  state.people.forEach((_, index) => {
    const row = element('li');
    row.append(element('strong', personName(index)));
    if (index > 0) row.append(button(`Remove person ${index + 1}`, () => {
      removePerson(state, index);
      render();
      wizard.querySelector('#add-person').focus();
    }, 'text'));
    list.append(row);
  });
  const add = button('Add person', () => {
    state.people.push({});
    render();
    wizard.querySelector('.assessment-members li:last-child button').focus();
  });
  add.id = 'add-person';
  wizard.append(list, add);
  actions(button('Back', back), button('Continue', next, 'dark'));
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

function renderQuestion(entry) {
  const { question, index, key } = entry;
  const group = index == null ? 'About your household' : index === 0 ? 'About you' : personName(index);
  const title = heading(group, topicName(question.topic));
  const field = questionInput(question, getAnswer(state, entry));
  const prompt = field.node.querySelector('legend, label > span') ?? field.node.firstElementChild;
  prompt.id = 'current-question';
  title.setAttribute('aria-describedby', prompt.id);
  const help = fieldHelp(question, key);
  if (help) wizard.append(help);
  const error = fieldError(field, key, help);
  wizard.append(field.node, error);
  const panel = urgentPanel();
  const preview = () => renderReferrals(panel, urgentReferrals(state, entry, field.read()));
  field.node.addEventListener('input', () => showError(field, error));
  field.node.addEventListener('change', preview);
  preview();
  function save(value) {
    if (!setAnswer(state, entry, value)) {
      showError(field, error, inputError(question));
      return;
    }
    next();
  }
  const controls = [button('Back', back), button('Skip', () => save(skipped))];
  if (question.topic && !editReturn) {
    controls.push(button('Skip remaining topic questions', () => nextTopic(question.topic), 'text'));
  }
  actions(...controls, button('Continue', () => save(field.read()), 'dark'));
}

function renderRecords(scope) {
  const settings = recordSettings[scope];
  const rows = state.records[scope];
  const list = element('div', null, 'assessment-records');
  const records = [];
  heading(settings.label);
  wizard.append(element('p', settings.help), list);
  const add = button(`Add ${settings.singular}`, () => {
    rows.push({ answers: {} });
    const card = appendCard(rows.length - 1, true);
    card.querySelector('summary').focus();
  });
  wizard.append(add);

  function removeRecord(index) {
    rows.splice(index, 1);
    render();
    wizard.querySelector('.assessment-card > button').focus();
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
  wizard.append(element('p', 'Check what you shared, edit an answer or leave it skipped. Your results use the answers that apply to your current choices.'));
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
    if (state.mode !== 'quick') controls.push(button('Edit topics', () => edit('topics')));
    controls.push(button('Edit household members', () => edit('members')));
    for (const [scope, settings] of Object.entries(recordSettings)) {
      if (stepKeys.has(`${scope}-records`)) {
        controls.push(button(`Edit ${settings.label.toLowerCase()}`, () => edit(`${scope}-records`)));
      }
    }
  }
  actions(...controls, button('See results', next, 'dark'));
}

function renderResult(row) {
  const article = element('article', null, 'assessment-result');
  const title = element('div', null, 'assessment-result-title');
  title.append(element('h3', row.name), element('span', row.statusText, 'assessment-status'));
  article.append(title);
  for (const match of row.matchesText) article.append(element('p', match));
  if (row.missing.length) {
    const missing = element('ul');
    for (const fact of row.missing) missing.append(element('li', fact));
    article.append(element('p', 'Still to confirm', 'result-label'), missing);
  }
  if (row.documents) article.append(element('p', 'What to prepare', 'result-label'), element('p', row.documents));
  for (const line of row.existingText) article.append(element('p', line));
  if (row.calcResult) {
    const cr = row.calcResult;
    const badge = element('div', null, `calc-estimate-box calc-status-${cr.status}`);
    const amt = cr.annual_value > 0
      ? `$${Math.round(cr.monthly_value).toLocaleString('en-US')}/mo ($${Math.round(cr.annual_value).toLocaleString('en-US')}/yr)`
      : '$0 estimated';
    badge.append(
      element('strong', `${amt} (${cr.tier_label})`),
      element('span', `${cr.percent_of_metric}% ${cr.metric_name} · ${cr.notes}`, 'calc-estimate-note'),
    );
    article.append(badge);
  } else if (row.estimate) {
    article.append(element('p', row.estimate));
  }
  const links = element('ul', null, 'result-links');
  const addLink = (label, url) => {
    const item = element('li');
    item.append(link(label, url));
    links.append(item);
  };
  addLink(row.kind === 'referral' ? 'Official resource' : 'Official application instructions', row.source);
  const resource = window.CT_RESOURCE_RECORDS.find(record => record.id === row.resource);
  if (resource && resource.url !== row.source) addLink(resource.name, resource.url);
  const form = window.CT_FORM_RECORDS.find(record => record.id === row.form);
  if (form) addLink(form.title, form.officialUrl);
  article.append(links);
  return article;
}

function renderResults() {
  heading('Benefits to explore');
  wizard.append(element('p', 'Use these results to decide where to ask about applying. Agencies determine eligibility.'));
  const snapshot = activeState(state);
  const outside = !isConnecticutLocation(snapshot.answers.region);
  const notice = noticeHelp(snapshot);
  const urgent = urgentReferrals(state);
  const rows = outside ? [] : reportRows(assess(snapshot));
  if (outside) {
    const info = element('p', 'This assessment covers Connecticut. ');
    info.append(link('Find local services through 211', 'https://www.211.org/'));
    wizard.append(info);
  }
  renderReferrals(urgentPanel(), urgent);
  if (notice) {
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
  if (!outside) {
    const { profile, meta, calculation, comparison } = evaluateQuestionnaireState(snapshot);
    recordAnalyticsEvent({ source: 'questionnaire', eventType: 'assessment_completed', assessmentMode: state.mode, ctRegion: profile.region, metadata: { topics_count: (snapshot.topics || []).length, income_reported: meta.income_reported } });
    if (calculation && comparison) {
      recordAnalyticsSubmission({
        ...buildAnalyticsPayload({ profile, comparison, source: 'questionnaire', scenarioLabel: `Screener (${state.mode})` }),
        assessment_mode: state.mode,
        topics: snapshot.topics || [],
      });
    }
    const summaryBox = element('section', null, 'calc-summary-banner');
    summaryBox.setAttribute('aria-label', '2026–2027 Connecticut benefits estimate');
    if (calculation) {
      const fmtUsd = (n) => `$${Math.round(Number(n) || 0).toLocaleString('en-US')}`;
      summaryBox.append(element('h3', '2026–2027 Estimated Household Benefits & Net Resources'));
      const grid = element('div', null, 'calc-kpi-grid');
      const kpis = [
        ['Annual Gross Income', fmtUsd(calculation.annual_gross_income), `${calculation.pct_fpl}% FPL · ${calculation.pct_smi}% CT SMI`],
        ['Estimated Total Benefits', `${fmtUsd(calculation.total_benefits_annual)}/yr`, `${fmtUsd(calculation.total_benefits_monthly)}/mo across CT programs`],
        ['Estimated Taxes (FICA + Fed + CT)', fmtUsd(calculation.estimated_taxes_annual), 'Simplified 2026 estimate'],
        ['Estimated Net Resources', `${fmtUsd(calculation.net_resources_annual)}/yr`, `${fmtUsd(calculation.net_resources_monthly)}/mo take-home + benefits`],
      ];
      for (const [lbl, val, sub] of kpis) {
        const card = element('div', null, 'calc-kpi');
        card.append(element('span', lbl, 'calc-kpi-label'), element('strong', val, 'calc-kpi-value'), element('span', sub, 'calc-kpi-sub'));
        grid.append(card);
      }
      summaryBox.append(grid);
      const nearCliff = calculation.programs.filter((pr) => pr.status === 'near_cliff');
      if (nearCliff.length) {
        summaryBox.append(element('p', `Benefits cliff watch: You are within 8% of the income limit for ${nearCliff.map((pr) => pr.name).join(', ')}.`, 'calc-cliff-note'));
      }
    } else {
      summaryBox.append(
        element('h3', 'Want exact 2026–2027 dollar estimates & benefits cliff modeling?'),
        element('p', 'Add your household income in Full or Deep mode, or open the interactive Benefits Cliff Calculator with your household details already filled in.'),
      );
    }
    const handoffBtn = button('Open in Benefits Cliff Calculator →', () => {
      recordAnalyticsEvent({ source: 'questionnaire', eventType: 'questionnaire_to_calculator_handoff', assessmentMode: state.mode, ctRegion: profile.region });
      saveCalculatorHandoff(profile);
      window.location.href = 'calculator.html?from=questionnaire';
    }, 'dark');
    const handoffRow = element('div', null, 'assessment-actions');
    handoffRow.append(handoffBtn);
    summaryBox.append(handoffRow);
    wizard.append(summaryBox);
    if (calculation) {
      const packetHost = element('div');
      wizard.append(packetHost);
      renderAgencyPacketWidget(packetHost, () => ({ profile, proposedIncome: profile.annual_gross_income, scenarioLabel: 'Current Eligibility Snapshot' }));
    }
  }
  const relevant = rows.filter(row => row.interested);
  const other = rows.filter(row => !row.interested);
  for (const row of relevant) wizard.append(renderResult(row));
  if (other.length) {
    if (!relevant.length) wizard.append(element('p', 'Open Other Connecticut programs to browse official starting points.'));
    const alternatives = element('details', null, 'assessment-details other-programs');
    const catalog = element('div', null, 'other-program-results');
    catalog.append(...other.map(renderResult));
    alternatives.append(element('summary', 'Other Connecticut programs'), catalog);
    wizard.append(alternatives);
  }
  actions(button('Back to review', back), button('Print results', () => { recordAnalyticsEvent({ source: 'questionnaire', eventType: 'report_printed', assessmentMode: state.mode }); window.print(); }),
    button('Download PDF results', () => {
      recordAnalyticsEvent({ source: 'questionnaire', eventType: 'report_downloaded', assessmentMode: state.mode });
      const { profile, calculation, comparison } = outside
        ? { profile: null, calculation: null, comparison: null }
        : evaluateQuestionnaireState(snapshot);
      downloadScreenerPdf({ rows, profile, calculation, comparison, urgent, notice, mode: state.mode });
    }, 'dark'));
}

function render(focus = false) {
  wizard.replaceChildren();
  wizard.classList.toggle('shows-results', step === 'results');
  sessionActions.hidden = step === 'start';
  const list = steps(state);
  const index = list.findIndex(item => item.key === step);
  const entry = list[index];
  const count = list.length - 2;
  if (index > 0 && step !== 'results') {
    const label = element('p', `Step ${index} of ${count}`, 'assessment-progress-label');
    const meter = element('progress', null, 'assessment-progress');
    meter.value = index;
    meter.max = count;
    meter.setAttribute('aria-hidden', 'true');
    const progress = element('div');
    progress.append(label, meter);
    wizard.append(progress);
  }
  const views = { start: renderStart, topics: renderTopics, members: renderMembers, review: renderReview, results: renderResults };
  if (entry.question) renderQuestion(entry);
  else if (step.endsWith('-records')) renderRecords(step.slice(0, -'-records'.length));
  else views[step]();

  if (focus) {
    focusHeading();
    wizard.querySelector('[data-editing-record] summary')?.focus();
  }
  reviewFocus = undefined;
}

document.querySelector('#reset').addEventListener('click', () => clear());
document.querySelector('#exit').addEventListener('click', () => clear(false));
clearOnLeave(() => clear(false));
render();
