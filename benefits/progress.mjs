/**
 * Optional "save my place". Nothing is written until someone turns it on, and
 * the copy never leaves this browser.
 */
import { initialState, recordScopes, reviewEntries, getAnswer } from './state.mjs';
import { valid } from './validation.mjs';

export const savedKey = 'liberty_ascent_screener_saved_v1';
export const keepDays = 14;
const day = 24 * 60 * 60 * 1000;
const maxPeople = 20;
const maxRecords = 50;

const plain = value => value != null && typeof value === 'object' && !Array.isArray(value);
const answersOf = value => plain(value) ? { ...value } : {};

export function serialize(state, page, now = Date.now()) {
  const { mode, answers, people, topics, records } = state;
  return JSON.stringify({ version: 1, savedAt: now, page, mode, answers, people, topics, records });
}

/** Rebuilds a state from saved text, dropping anything that is not a valid answer. */
export function restore(text, schema, now = Date.now()) {
  let saved;
  try { saved = JSON.parse(text); } catch { return undefined; }
  if (!plain(saved) || saved.version !== 1 || !Number.isFinite(saved.savedAt)) return undefined;
  if (saved.savedAt > now + day || now - saved.savedAt > keepDays * day) return undefined;
  if (!['quick', 'full', 'deep'].includes(saved.mode) || !Array.isArray(saved.people) || !saved.people.length) return undefined;
  const state = initialState(schema);
  state.mode = saved.mode;
  state.answers = answersOf(saved.answers);
  state.people = saved.people.slice(0, maxPeople).map(answersOf);
  state.topics = schema.topics.map(({ id }) => id).filter(id => Array.isArray(saved.topics) && saved.topics.includes(id));
  for (const scope of recordScopes) {
    const rows = Array.isArray(saved.records?.[scope]) ? saved.records[scope] : [];
    state.records[scope] = rows.slice(0, maxRecords).filter(plain).map(row => ({
      ...(Number.isInteger(row.person) && state.people[row.person] ? { person: row.person } : {}),
      answers: answersOf(row.answers),
    }));
  }
  for (const entry of reviewEntries(state)) {
    const value = getAnswer(state, entry);
    if (value === undefined || valid(entry.question, value)) continue;
    const target = entry.recordIndex != null ? state.records[entry.question.scope][entry.recordIndex].answers :
      entry.index == null ? state.answers : state.people[entry.index];
    delete target[entry.question.id];
  }
  return { state, page: typeof saved.page === 'string' ? saved.page : undefined, savedAt: saved.savedAt };
}

export function save(state, page) {
  try { localStorage.setItem(savedKey, serialize(state, page)); return true; } catch { return false; }
}

export function load(schema) {
  try {
    const text = localStorage.getItem(savedKey);
    if (!text) return undefined;
    const saved = restore(text, schema);
    if (!saved) localStorage.removeItem(savedKey);
    return saved;
  } catch { return undefined; }
}

export function forget() {
  try { localStorage.removeItem(savedKey); } catch { /* Storage is unavailable, so nothing was saved. */ }
}
