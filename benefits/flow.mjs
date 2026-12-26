/**
 * Turns the flat list of active questions from state.mjs into short pages.
 * Everything here is pure, so the page order can be tested without a browser.
 */
import { statewide, steps } from './state.mjs';
import { isConnecticutLocation } from './ct-towns.mjs';
import { isHousemate } from './questionnaire.mjs';
import { known } from './validation.mjs';

export const pageSize = 5;
export const needIds = ['food', 'coverage', 'heat', 'care', 'notice'];
export const moneyIds = ['quickIncome', 'incomeAmount', 'housingCost'];
export const memberIds = ['age', 'relationship', 'pregnancy'];

const needTopics = { food: 'food', coverage: 'health', heat: 'utilities', care: 'family', notice: 'appeals' };
const urgentTopics = { food: 'food', housing: 'housing', utilities: 'utilities' };

/** Topics to preselect, from what someone already said they need. */
export function suggestedTopics(state) {
  const picked = new Set(['income', 'expenses']);
  for (const [need, topic] of Object.entries(needTopics)) if (state.answers[need] === 'yes') picked.add(topic);
  if (urgentTopics[state.answers.urgent]) picked.add(urgentTopics[state.answers.urgent]);
  return state.schema.topics.map(({ id }) => id).filter(id => picked.has(id));
}

/** A unit is a run of questions about one subject, shown over one or more pages. */
export function units(state) {
  const core = new Map([
    ['urgent', { key: 'urgent', section: 'Your needs', entries: [] }],
    ['region', { key: 'region', section: 'Your needs', entries: [] }],
    ['needs', { key: 'needs', section: 'Your needs', entries: [] }],
    ['members', { key: 'members', section: 'Your household', entries: [] }],
    ['money', { key: 'money', section: 'Income and housing', entries: [] }],
  ]);
  const later = new Map();
  const details = new Map();
  let topics;
  for (const entry of steps(state)) {
    const { key, question, index } = entry;
    if (['start', 'review', 'results', 'members'].includes(key)) continue;
    if (key === 'topics') {
      topics = { key: 'topics', section: 'Topics', entries: [] };
    } else if (key.endsWith('-records')) {
      const scope = key.slice(0, -'-records'.length);
      const topic = state.schema.repeatables.find(record => record.scope === scope).topic;
      later.set(key, { key, scope, topic, section: topicLabel(state, topic), entries: [] });
    } else if (key === 'urgent' || key === 'region') {
      core.get(key).entries.push(entry);
    } else if (needIds.includes(key)) {
      core.get('needs').entries.push(entry);
    } else if (moneyIds.includes(key)) {
      core.get('money').entries.push(entry);
    } else if (memberIds.includes(question.id) || (question.housemate && isHousemate(state.people[index], index))) {
      core.get('members').entries.push(entry);
    } else {
      const { topic } = question;
      const target = topic ? later : details;
      const id = `${topic ?? 'details'}:${index ?? 'household'}`;
      if (!target.has(id)) {
        target.set(id, { key: id, topic, index, section: topic ? topicLabel(state, topic) : 'Your household', entries: [] });
      }
      target.get(id).entries.push(entry);
    }
  }
  const connecticut = isConnecticutLocation(state.answers.region);
  const start = [...core.values()].filter(unit => connecticut || ['urgent', 'region'].includes(unit.key) ||
    (unit.key === 'needs' && known(state.answers.region)));
  return [...start, ...(topics ? [topics] : []), ...details.values(), ...later.values()];
}

const topicLabel = (state, id) => state.schema.topics.find(topic => topic.id === id)?.label;

const paged = unit => unit.topic !== undefined && !unit.scope || unit.key.startsWith('details:');

const mentions = (conditions, ids) => (conditions ?? []).some(condition =>
  condition.any ? mentions(condition.any, ids) : ids.has(condition.id));

/**
 * The questions on the page that starts at `anchor`. Follow-ups to a question
 * on the page join it as soon as an answer makes them relevant.
 */
export function pageEntries(unit, anchor, { limit = pageSize, shown } = {}) {
  const from = Math.max(0, unit.entries.findIndex(({ key }) => key === anchor));
  const base = shown ?? new Set(unit.entries.slice(from, from + limit).map(({ key }) => key));
  const ids = new Set(unit.entries.filter(({ key }) => base.has(key)).map(({ question }) => question.id));
  return unit.entries.filter((entry, position) => {
    if (base.has(entry.key)) return true;
    if (!shown || position <= from || !mentions(entry.question.conditions, ids)) return false;
    ids.add(entry.question.id);
    return true;
  });
}

/** Every stop is `{ unit, anchor }`; `anchor` is undefined for single-page units. */
export function locate(state, key) {
  const all = units(state);
  for (const unit of all) {
    if (unit.key === key) return { unit, anchor: paged(unit) ? unit.entries[0].key : undefined };
    if (unit.entries.some(entry => entry.key === key)) return { unit, anchor: paged(unit) ? key : undefined };
  }
  return undefined;
}

export function firstPage(state) { return units(state)[0].key; }

/** Key of the stop after this one, given the questions it showed. */
export function nextPage(state, key, shownKeys = []) {
  const all = units(state);
  const here = locate(state, key);
  if (!here) return 'review';
  if (here.anchor !== undefined) {
    const last = Math.max(...here.unit.entries.map((entry, index) => shownKeys.includes(entry.key) ? index : -1));
    const following = here.unit.entries[last + 1];
    if (following) return following.key;
  }
  const next = all[all.findIndex(unit => unit.key === here.unit.key) + 1];
  return next ? (paged(next) ? next.entries[0].key : next.key) : 'review';
}

/** Key of the first page after every page of this page's topic. */
export function afterTopic(state, key) {
  const all = units(state);
  const { unit } = locate(state, key);
  const rest = all.slice(all.findIndex(item => item.key === unit.key) + 1);
  const next = rest.find(item => item.topic !== unit.topic);
  return next ? (paged(next) ? next.entries[0].key : next.key) : 'review';
}

/** Position by section, plus a 0 to 1 fraction for the progress bar. */
export function progress(current, key) {
  // Count the usual steps before a town is chosen, so the total doesn't jump.
  const state = known(current.answers.region) ? current :
    { ...current, answers: { ...current.answers, region: statewide } };
  const all = units(state);
  const here = locate(state, key);
  const sections = [...new Set(all.map(unit => unit.section))];
  const weight = unit => Math.max(1, paged(unit) ? Math.ceil(unit.entries.length / pageSize) : 1);
  const total = all.reduce((sum, unit) => sum + weight(unit), 0) + 1;
  if (!here) return { section: 'Review', step: sections.length + 1, steps: sections.length + 1, fraction: 1 };
  const before = all.slice(0, all.findIndex(unit => unit.key === here.unit.key)).reduce((sum, unit) => sum + weight(unit), 0);
  const inside = here.anchor === undefined ? 0 :
    Math.floor(here.unit.entries.findIndex(entry => entry.key === here.anchor) / pageSize);
  return {
    section: here.unit.section, step: sections.indexOf(here.unit.section) + 1, steps: sections.length + 1,
    fraction: (before + inside + 1) / (total + 1),
  };
}

