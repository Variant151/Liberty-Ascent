import { isConnecticutLocation } from './ct-towns.mjs';
import { activeState } from './state.mjs';

const national = { label: 'Find local help through 211', url: 'https://www.211.org/' };
const danger = { label: 'Call 911 if you are in immediate danger', url: 'tel:911' };
const connecticut = {
  food: { label: 'Find food today through Connecticut Foodshare', url: 'https://www.ctfoodshare.org/find-food' },
  housing: { label: 'Call 2-1-1 for housing help', url: 'tel:211' },
  utilities: { label: 'Call 2-1-1 for utility assistance', url: 'tel:211' },
  medication: { label: 'Call 2-1-1 for help finding medication resources', url: 'tel:211' },
  safety: { label: 'Find confidential domestic violence support through CTSafeConnect', url: 'https://www.ctsafeconnect.org/' },
  community: { label: 'Find immediate help through 211 Connecticut', url: 'https://www.211ct.org/' },
};
const safety = { label: 'Find confidential domestic violence support', url: 'https://www.thehotline.org/' };

export function urgentReferrals(state, entry, draft) {
  const { answers } = activeState(state);
  if (entry?.question.scope === 'household') answers[entry.question.id] = draft;
  const kinds = new Set();
  if (['food', 'housing', 'utilities', 'danger'].includes(answers.urgent)) kinds.add(answers.urgent);
  if (answers.EM001 === 'yes' || answers.HO011 === 'yes') kinds.add('housing');
  if (answers.EM002 === 'yes' || answers.F007 === 'no') kinds.add('food');
  if (answers.EM003 === 'yes' || answers.U008 === 'yes' || answers.U010 === 'yes' || answers.U017 === 'yes') kinds.add('utilities');
  if (answers.EM004 === 'yes') kinds.add('medication');
  if (answers.EM008 === 'yes') kinds.add('safety');
  if (answers.EM005 === 'yes' || answers.EM006 === 'yes' || answers.EM015 === 'yes') kinds.add('community');

  return [...new Set([...kinds].map(kind => {
    if (kind === 'danger') return danger;
    if (isConnecticutLocation(answers.region)) return connecticut[kind];
    // These telephone referrals are available before a state is selected.
    if (answers.region == null && ['housing', 'utilities'].includes(kind)) return connecticut[kind];
    return kind === 'safety' ? safety : national;
  }))];
}
