const formRecords = window.CT_FORM_RECORDS || [];
const tabs = [document.querySelector('#services-tab'), document.querySelector('#forms-tab')];
const panels = [document.querySelector('#services-panel'), document.querySelector('#forms-panel')];
const serviceFilters = document.querySelector('#service-filters');
const libraryShell = document.querySelector('.library-shell');
const libraryTitle = document.querySelector('#library-title');
const formSearch = document.querySelector('#form-search');
const formCategory = document.querySelector('#form-category');
const formList = document.querySelector('#form-list');
const formCount = document.querySelector('#form-count');
const emptyForms = document.querySelector('#no-forms');
const clearFormSearch = document.querySelector('#clear-form-search');

function selectTab(index, focus = false) {
  tabs.forEach((tab, tabIndex) => {
    const selected = tabIndex === index;
    tab.setAttribute('aria-selected', String(selected));
    tab.tabIndex = selected ? 0 : -1;
    panels[tabIndex].hidden = !selected;
  });
  serviceFilters.hidden = index !== 0;
  libraryShell.classList.toggle('forms-mode', index === 1);
  libraryTitle.textContent = index === 0 ? 'Search services and programs' : 'Search forms and applications';
  if (focus) tabs[index].focus();
}

tabs.forEach((tab, index) => {
  tab.addEventListener('click', () => selectTab(index));
  tab.addEventListener('keydown', (event) => {
    if (event.key === 'ArrowRight' || event.key === 'ArrowLeft') {
      event.preventDefault();
      selectTab((index + (event.key === 'ArrowRight' ? 1 : tabs.length - 1)) % tabs.length, true);
    }
  });
});
selectTab(0);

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
  for (const [label, value] of [['Issued by', form.provider], ['Status', form.autofillStatus.replaceAll('-', ' ')], ['Personal data', 'Only enters the local preparation flow after your choice']]) {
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
  card.append(heading, description, metadata, note, footer);
  return card;
}

function renderForms() {
  const query = formSearch.value.trim().toLowerCase();
  const filtered = formRecords.filter((form) => {
    const topicMatch = formCategory.value === 'all' || form.topic === formCategory.value;
    const searchable = [form.title, form.provider, form.topic, form.kind, form.purpose, form.searchTerms].join(' ').toLowerCase();
    return topicMatch && (!query || searchable.includes(query));
  });
  formList.replaceChildren(...filtered.map(createFormCard));
  formCount.textContent = `${filtered.length} ${filtered.length === 1 ? 'form or application' : 'forms and applications'}${query ? ` matching “${formSearch.value.trim()}”` : ''}`;
  emptyForms.hidden = filtered.length > 0;
  clearFormSearch.hidden = !query;
}

formSearch.addEventListener('input', renderForms);
formCategory.addEventListener('change', renderForms);
clearFormSearch.addEventListener('click', () => { formSearch.value = ''; renderForms(); formSearch.focus(); });
renderForms();
