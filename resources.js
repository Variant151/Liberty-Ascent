const records = window.CT_RESOURCE_RECORDS || [];
const categoryNames = {
  basic_needs: 'Benefits, food & basic needs',
  health: 'Health coverage & care',
  housing: 'Housing & eviction',
  utilities: 'Utilities & energy',
  income_work: 'Income, work & leave',
  family: 'Children & family',
  safety: 'Safety & crisis support',
  civic_rights: 'Consumer, legal & civic rights',
  specialized: 'Specialized support',
};
const topicLabels = {
  all: 'All topics',
  basic_needs: 'Food & benefits',
  health: 'Health',
  housing: 'Housing',
  utilities: 'Utilities',
  income_work: 'Work & income',
  family: 'Family',
  safety: 'Safety',
  civic_rights: 'Civic & legal rights',
  specialized: 'Specialized support',
};
const analyticsTopics = {
  basic_needs: 'basic_needs',
  health: 'health',
  housing: 'housing_utilities',
  utilities: 'housing_utilities',
  income_work: 'income_work',
  family: 'family_safety',
  safety: 'family_safety',
  civic_rights: 'specialized',
  specialized: 'specialized',
};
const search = document.querySelector('#resource-search');
const clearButton = document.querySelector('#clear-resource-search');
const categoryFilter = document.querySelector('#category-filter');
const providerFilter = document.querySelector('#provider-filter');
const audienceFilter = document.querySelector('#audience-filter');
const sortSelect = document.querySelector('#sort-resources');
const count = document.querySelector('#resource-count');
const list = document.querySelector('#resource-list');
const emptyState = document.querySelector('#no-resources');
const filterDialog = document.querySelector('#service-filters');
const filterButton = document.querySelector('#open-filters');
const filterCount = document.querySelector('#active-filter-count');
const showResults = document.querySelector('#show-filter-results');
const topicChips = document.querySelector('#topic-chips');

for (const [value, label] of Object.entries(categoryNames)) {
  const option = document.createElement('option');
  option.value = value;
  option.textContent = label;
  categoryFilter.append(option);
}
for (const [value, label] of Object.entries(topicLabels)) {
  const chip = document.createElement('button');
  chip.className = 'topic-chip';
  chip.type = 'button';
  chip.dataset.topic = value;
  chip.textContent = label;
  chip.addEventListener('click', () => {
    categoryFilter.value = value;
    renderResources();
  });
  topicChips.append(chip);
}

const audiences = [...new Set(records.flatMap((resource) => resource.audience))].sort((a, b) => a.localeCompare(b));
for (const audience of audiences) {
  const option = document.createElement('option');
  option.value = audience;
  option.textContent = audience;
  audienceFilter.append(option);
}

const longDate = (date) => new Date(`${date}T12:00:00`).toLocaleDateString('en-US', { year: 'numeric', month: 'long', day: 'numeric' });

function createResourceCard(resource) {
  const article = document.createElement('article');
  article.className = 'library-record';
  const heading = document.createElement('div');
  heading.className = 'record-heading';
  const headingText = document.createElement('div');
  const category = document.createElement('span');
  category.className = 'record-category';
  category.textContent = categoryNames[resource.category] || 'Other support';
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
    void window.LAUseCases?.record('resource_opened', 'resources', analyticsTopics[resource.category] || 'specialized');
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

function matchingRecords() {
  const query = search.value.trim().toLowerCase();
  const words = query ? query.split(/\s+/) : [];
  const filtered = records.filter((resource) => {
    const matchesCategory = categoryFilter.value === 'all' || resource.category === categoryFilter.value;
    const matchesProvider = providerFilter.value === 'all' || resource.providerType === providerFilter.value;
    const matchesAudience = audienceFilter.value === 'all' || resource.audience.includes(audienceFilter.value);
    const searchable = [resource.name, resource.provider, resource.categoryLabel, resource.description, resource.coverage, resource.access, ...resource.audience, resource.keywords].join(' ').toLowerCase();
    return matchesCategory && matchesProvider && matchesAudience && words.every((word) => searchable.includes(word));
  });
  if (sortSelect.value === 'name') filtered.sort((a, b) => a.name.localeCompare(b.name));
  else if (query) {
    const titleMatches = (resource) => resource.name.toLowerCase().includes(query);
    filtered.sort((a, b) => Number(titleMatches(b)) - Number(titleMatches(a)));
  }
  return filtered;
}

function renderResources() {
  const visible = matchingRecords();
  const resultLabel = `${visible.length} ${visible.length === 1 ? 'resource' : 'resources'}`;
  list.replaceChildren(...visible.map(createResourceCard));
  emptyState.hidden = visible.length > 0;
  count.textContent = resultLabel;
  showResults.textContent = `Show ${resultLabel}`;
  clearButton.hidden = !search.value;
  const activeCount = [categoryFilter, providerFilter, audienceFilter].filter((select) => select.value !== 'all').length;
  filterCount.textContent = String(activeCount);
  filterCount.hidden = activeCount === 0;
  filterButton.setAttribute('aria-label', activeCount ? `Filters, ${activeCount} active` : 'Filters');
  for (const chip of topicChips.children) {
    chip.setAttribute('aria-pressed', String(chip.dataset.topic === categoryFilter.value));
  }
}

function resetFilters() {
  categoryFilter.value = 'all';
  providerFilter.value = 'all';
  audienceFilter.value = 'all';
  sortSelect.value = 'relevance';
  renderResources();
}

search.addEventListener('input', renderResources);
categoryFilter.addEventListener('change', renderResources);
providerFilter.addEventListener('change', renderResources);
audienceFilter.addEventListener('change', renderResources);
sortSelect.addEventListener('change', renderResources);
clearButton.addEventListener('click', () => {
  search.value = '';
  renderResources();
  search.focus();
});
filterButton.addEventListener('click', () => filterDialog.showModal());
filterDialog.addEventListener('close', () => filterButton.focus({ preventScroll: true }));
document.querySelector('#reset-filters').addEventListener('click', resetFilters);
document.querySelector('#empty-reset').addEventListener('click', () => {
  search.value = '';
  resetFilters();
  search.focus();
});

const requestedTopic = new URLSearchParams(window.location.search).get('topic');
if (Object.hasOwn(categoryNames, requestedTopic)) categoryFilter.value = requestedTopic;
renderResources();
