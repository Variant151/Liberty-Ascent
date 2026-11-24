const noticeInput = document.querySelector('#notice-text');
const counter = document.querySelector('#char-count');
const result = document.querySelector('#result');
const explainButton = document.querySelector('#explain-button');

noticeInput.addEventListener('input', () => {
  counter.textContent = `${noticeInput.value.length.toLocaleString()} / 5,000`;
  explainButton.disabled = noticeInput.value.length > 5000;
});

document.querySelector('#clear-button').addEventListener('click', () => {
  noticeInput.value = '';
  counter.textContent = '0 / 5,000';
  result.hidden = true;
  noticeInput.focus();
});

function escapeHTML(value) {
  return value.replace(/[&<>"']/g, (char) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char]);
}

function findMatches(text, pattern) {
  const found = [];
  const regex = new RegExp(pattern, 'gi');
  for (const match of text.matchAll(regex)) {
    found.push(match[0]);
    if (found.length === 8) break;
  }
  return [...new Set(found)];
}

function nearbySentence(text, phrase) {
  const index = text.toLowerCase().indexOf(phrase.toLowerCase());
  if (index < 0) return '';
  const start = Math.max(0, text.lastIndexOf('.', index), text.lastIndexOf('\n', index)) + 1;
  const endCandidates = [text.indexOf('.', index), text.indexOf('\n', index)].filter((i) => i >= 0);
  const end = endCandidates.length ? Math.min(...endCandidates) + 1 : Math.min(text.length, index + 220);
  return text.slice(start, Math.min(end, start + 300)).trim();
}

explainButton.addEventListener('click', () => {
  const text = noticeInput.value.trim();
  if (!text) {
    result.innerHTML = '<h3>Start with a few lines</h3><p>Paste the part that is confusing you. Remove personal details first.</p>';
    result.hidden = false;
    noticeInput.focus();
    return;
  }
  if (text.length > 5000) {
    result.innerHTML = '<h3>This preview handles up to 5,000 characters</h3><p>Try a shorter section of the notice, such as the decision or appeal instructions.</p>';
    result.hidden = false;
    return;
  }

  // Deliberately simple local scanning: it does not interpret law or infer missing deadlines.
  const dates = findMatches(text, String.raw`\b(?:\d{1,2}[/-]\d{1,2}(?:[/-]\d{2,4})?|(?:January|February|March|April|May|June|July|August|September|October|November|December)\s+\d{1,2}(?:,\s*\d{4})?)\b`);
  const periods = findMatches(text, String.raw`\b\d+\s*(?:calendar\s+days?|business\s+days?|days?|weeks?|months?)\b`);
  const responseWords = findMatches(text, String.raw`\b(?:appeal|hearing|request|respond|provide|submit|send|call|contact|deadline|due|by|before)\b`);
  const decisionWords = findMatches(text, String.raw`\b(?:denied|closed|terminated|reduced|changed|approved|suspended|overpayment|eligible|ineligible|discontinued)\b`);
  const excerpt = (phrase) => {
    const sentence = nearbySentence(text, phrase);
    return sentence ? `<p class="found-quote">“${escapeHTML(sentence)}”</p>` : '';
  };
  const list = (values) => values.length ? `<ul>${values.map((value) => `<li>${escapeHTML(value)}</li>`).join('')}</ul>` : '<p>No clear match found in the text you pasted.</p>';
  const deadlineIntro = dates.length || periods.length
    ? '<p>These date or time phrases appear in your text. This preview does not know which one is your response deadline.</p>'
    : '<p>I did not spot a clear date or time period. The notice may still include one elsewhere.</p>';

  result.innerHTML = `
    <h3>Here’s what to review</h3>
    <div class="result-group"><strong>Possible decision words</strong>${list(decisionWords)}</div>
    <div class="result-group"><strong>Dates and time periods mentioned</strong>${deadlineIntro}${list([...dates, ...periods])}</div>
    <div class="result-group"><strong>Response words to look for</strong>${list(responseWords)}</div>
    ${dates[0] ? excerpt(dates[0]) : ''}
    <p class="result-warning"><strong>Please verify:</strong> This is a simple text scan, not an explanation of your case. It cannot tell which deadline applies or calculate a due date. Read the full notice and contact the agency or a qualified advocate to confirm.</p>`;
  result.hidden = false;
  result.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
});
