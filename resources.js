const search = document.querySelector('#resource-search');
const clearButton = document.querySelector('#clear-resource-search');
const count = document.querySelector('#resource-count');
const groups = [...document.querySelectorAll('[data-resource-group]')];
const cards = [...document.querySelectorAll('.directory-card')];

for (const card of cards) {
  card.querySelector('a')?.addEventListener('click', () => {
    const topic = card.closest('[data-resource-group]')?.dataset.topic || 'specialized';
    void window.LAUseCases?.record('resource_opened', 'resources', topic);
  });
}

function filterResources() {
  const query = search.value.trim().toLowerCase();
  let visible = 0;
  for (const card of cards) {
    const searchable = `${card.dataset.search} ${card.textContent}`.toLowerCase();
    const matches = !query || searchable.includes(query);
    card.hidden = !matches;
    if (matches) visible += 1;
  }
  for (const group of groups) {
    const hasVisibleCards = [...group.querySelectorAll('.directory-card')].some((card) => !card.hidden);
    group.hidden = !hasVisibleCards;
    if (query && hasVisibleCards) group.open = true;
  }
  clearButton.hidden = !query;
  count.textContent = query
    ? `${visible} ${visible === 1 ? 'resource' : 'resources'} match “${search.value.trim()}”.`
    : 'Browse resources by topic below.';
}

search.addEventListener('input', filterResources);
clearButton.addEventListener('click', () => {
  search.value = '';
  filterResources();
  search.focus();
});
