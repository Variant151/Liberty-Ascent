import { isConnecticutLocation } from './ct-towns.mjs';
import { active, isHousemate, questions } from './questionnaire.mjs';
import { frequencies, known, valid } from './validation.mjs';

// Stands in for a town when someone would rather not name theirs. Statewide
// rules still apply; only regional child care rates fall back to a default.
export const statewide = 'ct';

export const recordScopes = ['incomeSource', 'benefit', 'vehicle'];

export const initialState = schema => ({
  mode: 'quick',
  answers: {},
  people: [{}],
  topics: [],
  records: Object.fromEntries(recordScopes.map(scope => [scope, []])),
  schema,
});

export const catalog = state => state.schema;

export const entries = (state, scope, index) => questions
  .filter(question => question.scope === scope && active(question, state, index))
  .map(question => makeEntry(question, index));

export function answersFor(state, index) {
  return index == null ? state.answers : state.people[index];
}

function makeEntry(question, index, recordIndex) {
  const key = recordIndex != null ? `${question.scope}:${recordIndex}:${question.id}` :
    index == null ? question.id : `${index}:${question.id}`;
  return { question, index, recordIndex, key };
}

function answerTarget(state, { question, index, recordIndex }) {
  return recordIndex == null ? answersFor(state, index) :
    state.records[question.scope][recordIndex]?.answers;
}

export function getAnswer(state, entry) {
  return answerTarget(state, entry)?.[entry.question.id];
}

export function setAnswer(state, entry, value) {
  const target = answerTarget(state, entry);
  if (!target || !valid(entry.question, value)) return false;
  target[entry.question.id] = value;
  return true;
}

export function removePerson(state, index) {
  if (!Number.isInteger(index) || index < 1 || index >= state.people.length) return;
  state.people.splice(index, 1);
  for (const scope of recordScopes) {
    state.records[scope] = state.records[scope]
      .filter(row => row.person !== index)
      .map(row => row.person > index ? { ...row, person: row.person - 1 } : row);
  }
}

const schemaIndexes = new WeakMap();

const levels = { quick: 0, full: 1, detailed: 1, deep: 2 };

function masterLookup(schema) {
  if (!schemaIndexes.has(schema)) {
    const all = [...schema.questions, ...schema.repeatables.flatMap(record => record.fields)];
    schemaIndexes.set(schema, new Map(all.filter(field => typeof field !== 'string')
      .map(question => [question.id, question])));
  }
  return schemaIndexes.get(schema);
}

function conditionPasses(state, condition, entry, lookup, visiting) {
  if (condition.any) return condition.any.some(item => conditionPasses(state, item, entry, lookup, visiting));
  const controlling = lookup.get(condition.id);
  const scope = condition.scope ?? controlling?.scope ?? 'household';
  const index = scope === 'household' ? undefined : entry.index;
  const recordIndex = recordScopes.includes(scope) ? entry.recordIndex : undefined;
  let value;
  if (condition.id === 'P001') value = isConnecticutLocation(state.answers.P001 ?? state.answers.region) ? 'ct' : (state.answers.P001 ?? state.answers.region);
  else if (controlling) {
    const parent = makeEntry(controlling, index, recordIndex);
    if (!masterActive(state, parent, lookup, visiting)) return false;
    value = getAnswer(state, parent);
  } else {
    const legacy = questions.find(question => question.id === condition.id && question.scope === scope);
    if (!legacy || !active(legacy, state, index)) return false;
    value = answersFor(state, index)?.[condition.id];
  }
  if (!known(value)) return false;
  if (Object.hasOwn(condition, 'equals')) return value === condition.equals;
  if (condition.in) return condition.in.includes(value);
  if (condition.notIn) return !condition.notIn.includes(value);
  if (Object.hasOwn(condition, 'includes')) return Array.isArray(value) && value.includes(condition.includes);
  if (Object.hasOwn(condition, 'gte')) return typeof value === 'number' && value >= condition.gte;
  return false;
}

function ageGroup(state, person) {
  if (known(person.age)) return person.age;
  if (!state.topics.includes('household') || !Number.isInteger(person.P005)) return undefined;
  return person.P005 < 5 ? 'under5' : person.P005 < 13 ? 'child' :
    person.P005 < 18 ? 'teen' : person.P005 < 65 ? 'adult' : '65plus';
}

function masterActive(state, entry, lookup, visiting = new Set()) {
  const { question, index, recordIndex } = entry;
  if (visiting.has(entry.key) || !isConnecticutLocation(state.answers.region) ||
      levels[state.mode] < levels[question.mode] ||
      (question.topic && !state.topics.includes(question.topic))) return false;
  if (question.scope === 'person') {
    const person = state.people[index];
    if (!person) return false;
    const group = ageGroup(state, person);
    if (question.ageGroups && known(group) && !question.ageGroups.includes(group)) return false;
  }
  if (recordScopes.includes(question.scope) &&
      (recordIndex == null || !state.records[question.scope][recordIndex])) return false;
  visiting.add(entry.key);
  const result = (question.conditions ?? []).every(condition => conditionPasses(state, condition, entry, lookup, visiting));
  visiting.delete(entry.key);
  return result;
}

function availableRecords(state, record) {
  return isConnecticutLocation(state.answers.region) && levels[state.mode] >= levels[record.mode ?? 'full'] &&
    (!record.topic || state.topics.includes(record.topic)) &&
    (record.conditions ?? []).every(condition => conditionPasses(state, condition, {}, masterLookup(state.schema), new Set()));
}

export function recordEntries(state, scope, recordIndex) {
  const record = state.schema?.repeatables.find(item => item.scope === scope && recordScopes.includes(scope));
  const row = state.records[scope]?.[recordIndex];
  if (!isConnecticutLocation(state.answers.region) || !record || !row || !availableRecords(state, record)) return [];
  const lookup = masterLookup(state.schema);
  return record.fields.map(field => typeof field === 'string' ? lookup.get(field) : field)
    .map(question => makeEntry(question, row.person, recordIndex))
    .filter(entry => masterActive(state, entry, lookup));
}

export function steps(state) {
  const ct = isConnecticutLocation(state.answers.region);
  const region = state.schema && masterLookup(state.schema).get('P001');
  const household = entries(state, 'household').filter(({ question }) =>
    state.schema ? !question.detailed : question.id !== 'assets')
    .map(entry => entry.key === 'region' && region ? makeEntry({
      ...region, id: 'region', options: { ...region.options, [statewide]: 'Connecticut (town not shared)' },
    }) : entry);
  const basics = household.filter(({ key }) => ct || ['urgent', 'region', 'notice'].includes(key));
  const people = state.people.flatMap((_, index) => entries(state, 'person', index))
    .filter(({ question, index }) => {
      if (!state.schema || !question.detailed || (question.housemate && isHousemate(state.people[index], index))) return true;
      const relevant = {
        meals: state.answers.food === 'yes' || state.topics.includes('food'),
        tax: state.answers.coverage === 'yes' || state.topics.includes('health') || state.topics.includes('taxes'),
        wicIncomeProgram: state.answers.food === 'yes' || state.topics.includes('food'),
      };
      return Boolean(relevant[question.id]);
    });
  const result = [{ key: 'start' }, ...basics];
  if (!ct) return [...result, { key: 'review' }, { key: 'results' }];

  if (state.schema && levels[state.mode] > 0) result.push({ key: 'topics' });
  result.push({ key: 'members' }, ...people);
  if (!state.schema) result.push(...entries(state, 'household').filter(({ key }) => key === 'assets'));
  if (state.schema && levels[state.mode] > 0) {
    const lookup = masterLookup(state.schema);
    for (const topic of state.schema.topics) {
      if (!state.topics.includes(topic.id)) continue;
      for (const question of state.schema.questions) {
        if (question.topic !== topic.id || question.id === 'P001') continue;
        const candidates = question.scope === 'person' ? state.people.map((_, index) => makeEntry(question, index)) :
          question.scope === 'household' ? [makeEntry(question)] : [];
        result.push(...candidates.filter(entry => masterActive(state, entry, lookup)));
      }
      for (const record of state.schema.repeatables) {
        if (record.topic === topic.id && recordScopes.includes(record.scope) && availableRecords(state, record)) {
          result.push({ key: `${record.scope}-records` });
        }
      }
    }
  }

  return [...result, { key: 'review' }, { key: 'results' }];
}

export function reviewEntries(state, timeline = steps(state)) {
  return timeline.flatMap(entry => {
    if (entry.question) return [entry];
    const scope = entry.key.replace(/-records$/, '');
    return state.records[scope]?.flatMap((_, index) => recordEntries(state, scope, index)) ?? [];
  });
}

function intakeIncome(people, rows) {
  people.forEach((person, index) => {
    const entries = rows.filter(row => row.person === index);
    if (!entries.length && person.I028 === 'yes') {
      person.income = 'none';
      return;
    }
    if (!entries.length) return;
    const seen = new Set();
    const income = [];
    for (const { answers } of entries) {
      if (!known(answers.IS001) || !known(answers.IS002)) return;
      const { amount, frequency } = answers.IS002;
      if (!Object.hasOwn(frequencies, frequency) ||
          ['variable', 'starting', 'ended', 'one-time'].includes(answers.IS003) ||
          (person.I028 === 'yes' && amount > 0)) return;
      const key = JSON.stringify([answers.IS001, amount, frequency]);
      if (seen.has(key)) return;
      seen.add(key);
      income.push({ source: answers.IS001, amount, frequency });
    }
    person.income = income;
  });
}

export function activeState(state) {
  if (!state.schema) {
    const select = index => Object.fromEntries(entries(state, index == null ? 'household' : 'person', index)
      .map(({ question }) => [question.id, answersFor(state, index)[question.id]]));
    return { mode: state.mode, answers: select(), people: state.people.map((_, index) => select(index)) };
  }
  const snapshot = {
    mode: state.mode, answers: {}, people: state.people.map(() => ({})),
    topics: isConnecticutLocation(state.answers.region) && levels[state.mode] > 0 ? [...state.topics] : [],
    records: Object.fromEntries(recordScopes.map(scope => [scope, []])),
  };
  const timeline = steps(state);
  for (const entry of reviewEntries(state, timeline)) {
    const value = getAnswer(state, entry);
    if (value === undefined || !valid(entry.question, value)) continue;
    if (entry.recordIndex != null) {
      const scope = entry.question.scope;
      const row = snapshot.records[scope][entry.recordIndex] ??= {
        person: state.records[scope][entry.recordIndex].person, answers: {},
      };
      row.answers[entry.question.id] = value;
    } else {
      answersFor(snapshot, entry.index)[entry.question.id] = value;
    }
  }
  const stepKeys = new Set(timeline.map(entry => entry.key));
  for (const scope of recordScopes) {
    const scopeRows = snapshot.records[scope];
    if (stepKeys.has(`${scope}-records`)) {
      // Preserve incomplete income rows so the assessment cannot mistake a
      // partial list of payments for a complete reported total.
      snapshot.records[scope] = state.records[scope].map((row, index) =>
        scopeRows[index] ?? { person: row.person, answers: {} });
    }
  }
  if (known(snapshot.answers.region)) snapshot.answers.P001 = snapshot.answers.region;
  intakeIncome(snapshot.people, snapshot.records.incomeSource);
  return snapshot;
}
