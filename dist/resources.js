const records = window.CT_RESOURCE_RECORDS || [];
const categoryNames = {
  basic_needs: 'Benefits, food & basic needs',
  health: 'Health coverage & care',
  housing: 'Housing & eviction',
  utilities: 'Utilities & energy',
  income_work: 'Income, work & leave',
  family: 'Children & family',
  safety: 'Safety & crisis support',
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

for (const [value, label] of Object.entries(categoryNames)) {
  const option = document.createElement('option');
  option.value = value;
  option.textContent = label;
  categoryFilter.append(option);
}
document.querySelector('#library-total').textContent = String(records.length);

const audiences = [...new Set(records.flatMap((resource) => resource.audience))].sort((a, b) => a.localeCompare(b));
for (const audience of audiences) {
  const option = document.createElement('option');
  option.value = audience;
  option.textContent = audience;
  audienceFilter.append(option);
}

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
  status.textContent = resource.reviewedOn ? `Source last checked ${resource.reviewedOn}` : 'Review date not recorded · Confirm current details with provider';
  const link = document.createElement('a');
  link.href = resource.url;
  link.target = '_blank';
  link.rel = 'noreferrer';
  link.className = 'button button-dark';
  link.textContent = 'Visit resource ↗';
  link.addEventListener('click', () => {
    void window.LAUseCases?.record('resource_opened', 'resources', analyticsTopics[resource.category] || 'specialized');
  });
  footer.append(status, link);
  article.append(heading, description, metadata, footer);
  return article;
}

function matchingRecords() {
  const query = search.value.trim().toLowerCase();
  const filtered = records.filter((resource) => {
    const matchesCategory = categoryFilter.value === 'all' || resource.category === categoryFilter.value;
    const matchesProvider = providerFilter.value === 'all' || resource.providerType === providerFilter.value;
    const matchesAudience = audienceFilter.value === 'all' || resource.audience.includes(audienceFilter.value);
    const searchable = [resource.name, resource.provider, resource.categoryLabel, resource.description, resource.coverage, resource.access, ...resource.audience, resource.keywords].join(' ').toLowerCase();
    return matchesCategory && matchesProvider && matchesAudience && (!query || searchable.includes(query));
  });
  if (sortSelect.value === 'name') filtered.sort((a, b) => a.name.localeCompare(b.name));
  return filtered;
}

function renderResources() {
  const visible = matchingRecords();
  list.replaceChildren(...visible.map(createResourceCard));
  emptyState.hidden = visible.length > 0;
  count.textContent = `${visible.length} ${visible.length === 1 ? 'resource' : 'resources'}${search.value.trim() ? ` matching “${search.value.trim()}”` : ''}`;
  clearButton.hidden = !search.value;
}

function resetFilters() {
  search.value = '';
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
clearButton.addEventListener('click', () => { search.value = ''; renderResources(); search.focus(); });
document.querySelector('#reset-filters').addEventListener('click', resetFilters);
document.querySelector('#empty-reset').addEventListener('click', resetFilters);
renderResources();
