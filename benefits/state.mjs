import { active, questions } from './questionnaire.mjs';

export const initialState = () => ({ mode: 'quick', answers: {}, people: [{}] });
export const entries = (state, scope, index) => questions
  .filter(question => question.scope === scope && active(question, state, index))
  .map(question => ({ question, index, key: index == null ? question.id : `${index}:${question.id}` }));

export function answersFor(state, index) {
  return index == null ? state.answers : state.people[index];
}

export function activeState(state) {
  const select = index => Object.fromEntries(entries(state, index == null ? 'household' : 'person', index)
    .map(({ question }) => [question.id, answersFor(state, index)[question.id]]));
  return { mode: state.mode, answers: select(), people: state.people.map((_, index) => select(index)) };
}
