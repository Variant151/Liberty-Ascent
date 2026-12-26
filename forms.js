import { byText, shortList } from './shared/list-view.mjs';

const formRecords = window.CT_FORM_RECORDS || [];
const tabs = [document.querySelector('#services-tab'), document.querySelector('#forms-tab')];
const panels = [document.querySelector('#services-panel'), document.querySelector('#forms-panel')];
const formSearch = document.querySelector('#form-search');
const formCategory = document.querySelector('#form-category');
const formSort = document.querySelector('#sort-forms');
const SORTS = { name: byText((form) => form.title), topic: byText((form) => form.topic) };
const emptyForms = document.querySelector('#no-forms');
const clearFormSearch = document.querySelector('#clear-form-search');

function selectTab(index, focus = false) {
  tabs.forEach((tab, tabIndex) => {
    const selected = tabIndex === index;
    tab.setAttribute('aria-selected', String(selected));
    tab.tabIndex = selected ? 0 : -1;
    panels[tabIndex].hidden = !selected;
  });
  if (focus) tabs[index].focus();
}

tabs.forEach((tab, index) => {
  tab.addEventListener('click', () => selectTab(index));
  tab.addEventListener('keydown', (event) => {
    const destinations = {
      ArrowRight: (index + 1) % tabs.length,
      ArrowLeft: (index + tabs.length - 1) % tabs.length,
      Home: 0,
      End: tabs.length - 1,
    };
    if (!Object.hasOwn(destinations, event.key)) return;
    event.preventDefault();
    selectTab(destinations[event.key], true);
  });
});
const initialTab = new URLSearchParams(window.location.search).get('tab');
selectTab(initialTab === 'forms' ? 1 : 0);

const topics = [...new Set(formRecords.map((form) => form.topic))].sort((a, b) => a.localeCompare(b));
for (const topic of topics) {
  const option = document.createElement('option');
  option.value = topic;
  option.textContent = topic;
  formCategory.append(option);
}

function createFormCard(form) {
  const card = document.createElement('article');
  card.className = 'library-record form-record';
  const heading = document.createElement('div');
  heading.className = 'record-heading';
  const titleGroup = document.createElement('div');
  const topic = document.createElement('span');
  topic.className = 'record-category';
  topic.textContent = form.topic;
  const title = document.createElement('h3');
  title.textContent = form.title;
  titleGroup.append(topic, title);
  const kind = document.createElement('span');
  kind.className = 'provider-badge provider-directory';
  kind.textContent = form.kind;
  heading.append(titleGroup, kind);

  const description = document.createElement('p');
  description.className = 'record-description';
  description.textContent = form.purpose;
  const metadata = document.createElement('dl');
  metadata.className = 'record-metadata form-metadata';
  const personalDataHandling = form.fieldMapId === 'ct-jd-hm-5-rev-1-26-v1'
    ? 'Local by default; encrypted 30-day case record only after a separate opt-in'
    : 'Used only in the local preparation flow';
  for (const [label, value] of [['Issued by', form.provider], ['Status', form.autofillStatus.replaceAll('-', ' ')], ['Personal data', personalDataHandling]]) {
    const group = document.createElement('div');
    const term = document.createElement('dt');
    term.textContent = label;
    const detail = document.createElement('dd');
    detail.textContent = value;
    group.append(term, detail);
    metadata.append(group);
  }
  const note = document.createElement('p');
  note.className = 'form-record-note';
  note.textContent = form.prepNote || 'Use the official source for current forms and instructions. Liberty Ascent does not fill or submit this form.';
  const footer = document.createElement('div');
  footer.className = 'record-footer';
  const officialLink = document.createElement('a');
  officialLink.href = form.officialUrl;
  officialLink.target = '_blank';
  officialLink.rel = 'noreferrer';
  officialLink.className = 'button button-outline';
  officialLink.textContent = 'Open official source ↗';
  officialLink.addEventListener('click', () => {
    const topicMap = { Benefits: 'basic_needs', 'Housing & eviction': 'legal_help', 'Health coverage': 'health', 'Utilities & energy': 'housing_utilities', 'Income & work': 'income_work', 'Children & family': 'family_safety' };
    void window.LAUseCases?.record('resource_opened', 'resources', topicMap[form.topic] || 'specialized');
  });
  footer.append(officialLink);
  if (form.prepPath) {
    const prepLink = document.createElement('a');
    prepLink.href = form.prepForm
      ? `index.html?form=${encodeURIComponent(form.prepForm)}#prepare-response`
      : `index.html?path=${encodeURIComponent(form.prepPath)}#start-here`;
    prepLink.className = 'button button-dark';
    prepLink.textContent = form.prepLabel;
    prepLink.addEventListener('click', () => {
      const topicMap = { Benefits: 'basic_needs', 'Housing & eviction': 'legal_help', 'Health coverage': 'health', 'Utilities & energy': 'housing_utilities', 'Income & work': 'income_work', 'Children & family': 'family_safety' };
      void window.LAUseCases?.record('resource_opened', 'resources', topicMap[form.topic] || 'specialized', 'apply');
    });
    footer.append(prepLink);
  }
  const details = document.createElement('details');
  details.className = 'disclosure record-details';
  const summary = document.createElement('summary');
  summary.textContent = 'Form and preparation details';
  details.append(summary, metadata, note);
  card.append(heading, description, details, footer);
  return card;
}

const formList = shortList({
  list: document.querySelector('#form-list'), count: document.querySelector('#form-count'),
  create: createFormCard, one: 'form or application', many: 'forms and applications',
});

function renderForms() {
  const query = formSearch.value.trim().toLowerCase();
  const terms = query ? query.split(/\s+/) : [];
  const filtered = formRecords.filter((form) => {
    const topicMatch = formCategory.value === 'all' || form.topic === formCategory.value;
    const searchable = [form.title, form.provider, form.topic, form.kind, form.purpose, form.searchTerms].join(' ').toLowerCase();
    return topicMatch && terms.every((term) => searchable.includes(term));
  });
  if (SORTS[formSort.value]) filtered.sort(SORTS[formSort.value]);
  formList.show(filtered);
  emptyForms.hidden = filtered.length > 0;
  clearFormSearch.hidden = !formSearch.value;
}

formSearch.addEventListener('input', renderForms);
formCategory.addEventListener('change', renderForms);
formSort.addEventListener('change', renderForms);
clearFormSearch.addEventListener('click', () => { formSearch.value = ''; renderForms(); formSearch.focus(); });
renderForms();
