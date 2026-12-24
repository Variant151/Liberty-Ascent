import { CT_TOWNS } from './ct-towns.mjs';
import { element } from './fields.mjs';

const maxMatches = 6;
const towns = Object.entries(CT_TOWNS);

export function matchTowns(text) {
  const query = text.trim().toLowerCase();
  if (!query) return [];
  const starts = towns.filter(([, name]) => name.toLowerCase().startsWith(query));
  const contains = towns.filter(([, name]) => !name.toLowerCase().startsWith(query) && name.toLowerCase().includes(query));
  return [...starts, ...contains].slice(0, maxMatches);
}

/** A type-to-search list of the 169 Connecticut towns. */
export function townPicker(value) {
  let selected = value;
  let matches = [];
  let active = -1;
  const node = element('div', null, 'town-picker');
  const label = element('label', 'Town or city');
  const input = element('input');
  const list = element('ul', null, 'town-options');
  const status = element('p', null, 'sr-only');
  label.htmlFor = input.id = 'town-input';
  list.id = 'town-options';
  list.setAttribute('role', 'listbox');
  list.setAttribute('aria-label', 'Matching towns');
  status.setAttribute('role', 'status');
  input.type = 'text';
  input.autocomplete = 'off';
  input.spellcheck = false;
  input.placeholder = 'Start typing, for example Hartford';
  input.value = CT_TOWNS[value] ?? '';
  for (const [name, setting] of Object.entries({
    role: 'combobox', 'aria-autocomplete': 'list', 'aria-controls': list.id, 'aria-expanded': 'false',
  })) input.setAttribute(name, setting);
  node.append(label, input, list, status);

  function draw() {
    list.replaceChildren(...matches.map(([id, name], index) => {
      const option = element('li', name);
      option.id = `town-${id}`;
      option.setAttribute('role', 'option');
      option.setAttribute('aria-selected', String(index === active));
      // Keep focus in the input so the list does not close before the click.
      option.addEventListener('pointerdown', event => event.preventDefault());
      option.addEventListener('click', () => choose(index));
      return option;
    }));
    list.hidden = !matches.length;
    input.setAttribute('aria-expanded', String(matches.length > 0));
    if (active >= 0) input.setAttribute('aria-activedescendant', `town-${matches[active][0]}`);
    else input.removeAttribute('aria-activedescendant');
  }
  function close() {
    matches = [];
    active = -1;
    draw();
  }
  function choose(index) {
    [selected, input.value] = matches[index];
    close();
    input.dispatchEvent(new Event('change', { bubbles: true }));
  }
  input.addEventListener('input', () => {
    matches = matchTowns(input.value);
    selected = towns.find(([, name]) => name.toLowerCase() === input.value.trim().toLowerCase())?.[0];
    active = -1;
    draw();
    status.textContent = input.value.trim() ? `${matches.length} matching ${matches.length === 1 ? 'town' : 'towns'}` : '';
  });
  input.addEventListener('keydown', event => {
    if (event.key === 'Escape') close();
    if (!matches.length) return;
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      const change = event.key === 'ArrowDown' ? 1 : -1;
      active = (active + change + matches.length + (active < 0 && change < 0 ? 1 : 0)) % matches.length;
      draw();
    } else if (event.key === 'Enter') {
      event.preventDefault();
      choose(Math.max(0, active));
    }
  });
  input.addEventListener('blur', close);
  draw();
  return { node, input, read: () => selected };
}
