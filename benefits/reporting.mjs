import { estimate } from './estimates.mjs';

export function reportRows(results) {
  return results.map(result => ({
    ...result,
    matchesText: result.matches.flatMap(({ index, ageMatch, incomeMatch }) => [
      ...(ageMatch ? [`Person ${index + 1} meets the WIC child age criterion (under 5).`] : []),
      ...(incomeMatch ? [`Person ${index + 1} meets the WIC income criterion through reported program participation.`] : []),
    ]),
    estimate: estimate(result),
  }));
}

export function reportText(rows, notice, outside) {
  return [
    'Liberty Ascent — Benefits discovery',
    'Use these results to decide where to ask about applying. Agencies determine eligibility.',
    outside ? 'Connecticut program rules were not evaluated. Find local services at https://www.211.org/.' : '',
    notice ? 'Notice and appeal help: open Check a notice from the Liberty Ascent homepage. Follow the dates on your notice.' : '',
    ...rows.map(row => [
      `${row.name} — ${row.statusText}`,
      ...row.matchesText,
      `Still to confirm — ${row.missing.join('; ')}.`,
      `To prepare — ${row.documents}`,
      `Official application instructions — ${row.source}`,
      row.estimate,
    ].filter(Boolean).join('\n')),
  ].filter(Boolean).join('\n\n');
}
