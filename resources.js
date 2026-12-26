import { icon } from './shared/icons.mjs';
import { byText, shortList } from './shared/list-view.mjs';

const records = window.CT_RESOURCE_RECORDS;
const audienceGroups = window.CT_RESOURCE_AUDIENCE_GROUPS;
/** `counted` is the broader topic the site counts when someone opted in. */
const TOPICS = {
  basic_needs: { name: 'Benefits, food & basic needs', chip: 'Food & benefits', about: 'SNAP, WIC, cash help, and 2-1-1', icon: 'food', counted: 'basic_needs' },
  health: { name: 'Health coverage & care', chip: 'Health', about: 'HUSKY, Medicare help, and medical bills', icon: 'health', counted: 'health' },
  housing: { name: 'Housing & eviction', chip: 'Housing', about: 'Rent, eviction, deposits, and rebates', icon: 'home', counted: 'housing_utilities' },
  utilities: { name: 'Utilities & energy', chip: 'Utilities', about: 'Heating help and shutoff protection', icon: 'bolt', counted: 'housing_utilities' },
  income_work: { name: 'Income, work & leave', chip: 'Work & income', about: 'Jobs, unpaid wages, paid leave, and college', icon: 'work', counted: 'income_work' },
  family: { name: 'Children & family', chip: 'Family', about: 'Child care, child support, and aging', icon: 'child', counted: 'family_safety' },
  safety: { name: 'Safety & crisis support', chip: 'Safety', about: 'Domestic violence help and the 988 crisis line', icon: 'shield', counted: 'family_safety' },
  civic_rights: { name: 'Consumer, legal & civic rights', chip: 'Civic & legal rights', about: 'Discrimination, scams, records, and small claims', icon: 'scales', counted: 'specialized' },
  specialized: { name: 'Specialized support', chip: 'Specialized support', about: 'Veterans, immigrants, and civil legal help', icon: 'people', counted: 'specialized' },
};
const PROVIDER_ORDER = ['government', 'nonprofit', 'directory'];
const topicOrder = Object.keys(TOPICS);
const SORTS = {
  name: byText((resource) => resource.name),
  topic: (a, b) => topicOrder.indexOf(a.category) - topicOrder.indexOf(b.category),
  provider: (a, b) => PROVIDER_ORDER.indexOf(a.providerType) - PROVIDER_ORDER.indexOf(b.providerType),
};

const search = document.querySelector('#resource-search');
const clearButton = document.querySelector('#clear-resource-search');
const categoryFilter = document.querySelector('#category-filter');
const providerFilter = document.querySelector('#provider-filter');
const audienceFilter = document.querySelector('#audience-filter');
const sortSelect = document.querySelector('#sort-resources');
const count = document.querySelector('#resource-count');
const emptyState = document.querySelector('#no-resources');
const filterDialog = document.querySelector('#service-filters');
const filterButton = document.querySelector('#open-filters');
const filterCount = document.querySelector('#active-filter-count');
const showResults = document.querySelector('#show-filter-results');
const topicChips = document.querySelector('#topic-chips');
const topicTiles = document.querySelector('#topic-tiles');
const topicPicker = document.querySelector('#topic-picker');
const results = document.querySelector('#resource-results');
const listAll = document.querySelector('#list-all-resources');

/** True once someone asks for every topic in one list. Otherwise the page starts with the topics. */
let everything = false;

for (const [value, { name }] of Object.entries(TOPICS)) categoryFilter.append(new Option(name, value));
for (const [value, { label }] of Object.entries(audienceGroups)) audienceFilter.append(new Option(label, value));

for (const [value, label] of [['all', 'All topics'], ...Object.entries(TOPICS).map(([id, { chip }]) => [id, chip])]) {
  const chip = document.createElement('button');
  chip.className = 'topic-chip';
  chip.type = 'button';
  chip.dataset.topic = value;
  chip.textContent = label;
  chip.addEventListener('click', () => openTopic(value));
  topicChips.append(chip);
}

for (const [value, topic] of Object.entries(TOPICS)) {
  const total = records.filter((resource) => resource.category === value).length;
  const tile = document.createElement('button');
  tile.type = 'button';
  tile.className = 'topic-tile';
  tile.dataset.topic = value;
  const text = document.createElement('span');
  for (const [tag, content] of [['strong', topic.name], ['span', topic.about], ['small', `${total} ${total === 1 ? 'resource' : 'resources'}`]]) {
    const line = document.createElement(tag);
    line.textContent = content;
    text.append(line);
  }
  tile.append(icon(topic.icon), text);
  tile.addEventListener('click', () => openTopic(value));
  const entry = document.createElement('li');
  entry.append(tile);
  topicTiles.append(entry);
}
listAll.textContent = `See all ${records.length} in one list`;

const longDate = (date) => new Date(`${date}T12:00:00`).toLocaleDateString('en-US', { year: 'numeric', month: 'long', day: 'numeric' });

function createResourceCard(resource) {
  const article = document.createElement('article');
  article.className = 'library-record';
  const heading = document.createElement('div');
  heading.className = 'record-heading';
  const headingText = document.createElement('div');
  const category = document.createElement('span');
  category.className = 'record-category';
  category.textContent = TOPICS[resource.category]?.name ?? 'Other support';
  const title = document.createElement('h3');
  title.textContent = resource.name;
  headingText.append(category, title);
  const providerBadge = document.createElement('span');
  providerBadge.className = `provider-badge provider-${resource.providerType}`;
  providerBadge.textContent = resource.providerType === 'government' ? 'Government' : resource.providerType === 'nonprofit' ? 'Nonprofit' : 'Directory';
  heading.append(headingText, providerBadge);

  const description = document.createElement('p');
  description.className = 'record-description';
  description.textContent = resource.description;
  const metadata = document.createElement('dl');
  metadata.className = 'record-metadata';
  for (const [label, value] of [['Provider', resource.provider], ['Coverage', resource.coverage], ['Access', resource.access], ['Who it serves', resource.audience.join(', ')]]) {
    const group = document.createElement('div');
    const term = document.createElement('dt');
    term.textContent = label;
    const detail = document.createElement('dd');
    detail.textContent = value;
    group.append(term, detail);
    metadata.append(group);
  }
  const footer = document.createElement('div');
  footer.className = 'record-footer';
  const status = document.createElement('span');
  status.className = 'record-status';
  status.textContent = resource.reviewedOn ? `Source last checked ${longDate(resource.reviewedOn)}` : 'Review date not recorded · Confirm current details with provider';
  const link = document.createElement('a');
  link.href = resource.url;
  link.target = '_blank';
  link.rel = 'noreferrer';
  link.className = 'button button-dark';
  link.textContent = 'Visit resource ↗';
  link.setAttribute('aria-label', `Visit resource for ${resource.name}`);
  link.addEventListener('click', () => {
    void window.LAUseCases?.record('resource_opened', 'resources', TOPICS[resource.category]?.counted ?? 'specialized');
  });
  const details = document.createElement('details');
  details.className = 'disclosure record-details';
  const summary = document.createElement('summary');
  summary.textContent = 'Details and coverage';
  details.append(summary, metadata, status);
  footer.append(link);
  article.append(heading, description, details, footer);
  return article;
}

const resourceList = shortList({ list: document.querySelector('#resource-list'), count, create: createResourceCard, one: 'resource', many: 'resources' });

function matchingRecords() {
  const query = search.value.trim().toLowerCase();
  const words = query ? query.split(/\s+/) : [];
  const audience = audienceGroups[audienceFilter.value];
  const filtered = records.filter((resource) => {
    const matchesCategory = categoryFilter.value === 'all' || resource.category === categoryFilter.value;
    const matchesProvider = providerFilter.value === 'all' || resource.providerType === providerFilter.value;
    const matchesAudience = !audience || resource.audience.some((tag) => audience.tags.includes(tag));
    const searchable = [resource.name, resource.provider, resource.categoryLabel, resource.description, resource.coverage, resource.access, ...resource.audience, resource.keywords].join(' ').toLowerCase();
    return matchesCategory && matchesProvider && matchesAudience && words.every((word) => searchable.includes(word));
  });
  if (SORTS[sortSelect.value]) filtered.sort(SORTS[sortSelect.value]);
  else if (query) {
    const titleMatches = (resource) => resource.name.toLowerCase().includes(query);
    filtered.sort((a, b) => Number(titleMatches(b)) - Number(titleMatches(a)));
  }
  return filtered;
}

function renderResources() {
  const activeCount = [categoryFilter, providerFilter, audienceFilter].filter((select) => select.value !== 'all').length;
  const choosing = !everything && !activeCount && !search.value.trim();
  topicPicker.hidden = !choosing;
  results.hidden = choosing;
  const matches = matchingRecords();
  resourceList.show(choosing ? [] : matches);
  emptyState.hidden = choosing || matches.length > 0;
  showResults.textContent = `Show ${matches.length} ${matches.length === 1 ? 'resource' : 'resources'}`;
  clearButton.hidden = !search.value;
  filterCount.textContent = String(activeCount);
  filterCount.hidden = activeCount === 0;
  filterButton.setAttribute('aria-label', activeCount ? `Filters, ${activeCount} active` : 'Filters');
  for (const chip of topicChips.children) {
    const chosen = chip.dataset.topic === categoryFilter.value;
    chip.setAttribute('aria-pressed', String(chosen));
    // On phones the topics scroll sideways, so keep the chosen one in full view.
    if (chosen) topicChips.scrollLeft = chip.offsetLeft - topicChips.offsetLeft - (topicChips.clientWidth - chip.offsetWidth) / 2;
  }
}

/** The address holds the topic only, never what someone searched for. */
function saveAddress() {
  const url = new URL(window.location.href);
  const topic = categoryFilter.value !== 'all' ? categoryFilter.value : everything ? 'all' : null;
  if (url.searchParams.get('topic') === topic) return;
  url.searchParams.delete('tab');
  if (topic) url.searchParams.set('topic', topic);
  else url.searchParams.delete('topic');
  window.history.pushState(null, '', url);
}

function readAddress() {
  const topic = new URLSearchParams(window.location.search).get('topic');
  categoryFilter.value = Object.hasOwn(TOPICS, topic) ? topic : 'all';
  everything = topic === 'all';
}

function openTopic(value, { all = false } = {}) {
  const previous = categoryFilter.value;
  categoryFilter.value = value;
  everything = all;
  renderResources();
  saveAddress();
  // The button that was pressed may be gone, so move to its match in the new view.
  const target = results.hidden
    ? topicTiles.querySelector(`[data-topic="${previous}"]`) ?? topicTiles.querySelector('button')
    : topicChips.querySelector(`[data-topic="${value}"]`);
  target.focus();
}

function resetFilters() {
  categoryFilter.value = 'all';
  providerFilter.value = 'all';
  audienceFilter.value = 'all';
  sortSelect.value = 'relevance';
  everything = false;
  renderResources();
  saveAddress();
}

search.addEventListener('input', renderResources);
categoryFilter.addEventListener('change', () => { renderResources(); saveAddress(); });
providerFilter.addEventListener('change', renderResources);
audienceFilter.addEventListener('change', renderResources);
sortSelect.addEventListener('change', renderResources);
listAll.addEventListener('click', () => openTopic('all', { all: true }));
clearButton.addEventListener('click', () => {
  search.value = '';
  renderResources();
  search.focus();
});
filterButton.addEventListener('click', () => filterDialog.showModal());
filterDialog.addEventListener('close', () => filterButton.focus({ preventScroll: true }));
showResults.addEventListener('click', () => {
  // With no filters picked, "Show 53 resources" should do what it says.
  if (!results.hidden) return;
  everything = true;
  renderResources();
  saveAddress();
});
document.querySelector('#reset-filters').addEventListener('click', resetFilters);
document.querySelector('#empty-reset').addEventListener('click', () => {
  search.value = '';
  resetFilters();
  search.focus();
});
window.addEventListener('popstate', () => {
  search.value = '';
  providerFilter.value = 'all';
  audienceFilter.value = 'all';
  readAddress();
  renderResources();
});

readAddress();
renderResources();
