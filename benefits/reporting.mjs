import { estimate } from './estimates.mjs';

export function reportRows(results) {
  return results.map(result => ({
    ...result,
    matchesText: result.matches.flatMap(({ index, ageMatch, incomeMatch }) => [
      ...(ageMatch ? [`Person ${index + 1} meets the WIC child age criterion (under 5).`] : []),
      ...(incomeMatch ? [`Person ${index + 1} reported program participation that can satisfy the WIC income requirement if verified.`] : []),
    ]),
    existingText: (result.existing ?? []).map(({ person, status }) =>
      `Reported benefit status for ${person == null ? 'the household' : `Person ${person + 1}`}: ${status}.`),
    estimate: estimate(result),
  }));
}

export function noticeHelp(state) {
  const answers = state.answers;
  return ['notice', 'G001', 'G008', 'G014', 'G015', 'G016', 'G019', 'G020', 'G024']
    .some(id => answers[id] === 'yes');
}

export function reportText(rows, notice, outside, urgent = []) {
  return [
    'Liberty Ascent — Benefits discovery',
    'Use these results to decide where to ask about applying. Agencies determine eligibility.',
    outside ? 'Connecticut program rules were not evaluated. Find local services at https://www.211.org/.' : '',
    ...urgent.map(({ label, url }) => `${label} — ${url}`),
    notice ? 'Notice and appeal help: open Check a notice from the Liberty Ascent homepage. Follow the dates on your notice.' : '',
    ...rows.map(row => [
      `${row.name} — ${row.statusText}`,
      ...row.matchesText,
      ...(row.existingText ?? []),
      row.missing.length ? `Still to confirm — ${row.missing.join('; ')}.` : '',
      `To prepare — ${row.documents}`,
      `${row.kind === 'referral' ? 'Referral' : 'Official application instructions'} — ${row.source}`,
      row.estimate,
    ].filter(Boolean).join('\n')),
  ].filter(Boolean).join('\n\n');
}
