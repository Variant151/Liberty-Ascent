const noticeInput = document.querySelector('#notice-text');
const counter = document.querySelector('#char-count');
const result = document.querySelector('#result');
const explainButton = document.querySelector('#explain-button');
const noticeFileUpload = document.querySelector('#notice-file-upload');
const noticeCameraCapture = document.querySelector('#notice-camera-capture');
const noticeCameraButton = document.querySelector('#notice-camera-button');
const documentPreview = document.querySelector('#document-preview');
const documentName = document.querySelector('#document-name');
const documentImagePreview = document.querySelector('#document-image-preview');
const documentPdfPreview = document.querySelector('#document-pdf-preview');
const openDocumentPdf = document.querySelector('#open-document-pdf');
const documentError = document.querySelector('#document-error');
const clearDocumentButton = document.querySelector('#clear-document');
let selectedDocumentUrl = '';
const checklistFields = [
  ['Agency', '#agency-name'],
  ['Program', '#program-name'],
  ['Notice date (as printed)', '#notice-date'],
  ['Action or change date (as printed)', '#action-date'],
  ['Response wording copied from the notice', '#response-instructions'],
];

const sampleNotice = document.querySelector('#sample-notice');

function clearSelectedDocument() {
  if (selectedDocumentUrl) URL.revokeObjectURL(selectedDocumentUrl);
  selectedDocumentUrl = '';
  noticeFileUpload.value = '';
  noticeCameraCapture.value = '';
  documentName.textContent = '';
  documentImagePreview.removeAttribute('src');
  documentImagePreview.hidden = true;
  documentPdfPreview.hidden = true;
  openDocumentPdf.removeAttribute('href');
  documentError.textContent = '';
  documentPreview.hidden = true;
}

function selectNoticeDocument(input, otherInput) {
  const file = input.files?.[0];
  if (!file) return;

  clearSelectedDocument();
  otherInput.value = '';
  const method = input === noticeCameraCapture ? 'camera' : 'upload';
  const fileType = file.type === 'application/pdf' ? 'pdf' : file.type.startsWith('image/') ? 'image' : 'unsupported';
  const supportedType = file.type === 'application/pdf' || file.type.startsWith('image/');
  if (!supportedType) {
    documentPreview.hidden = false;
    documentError.textContent = 'Choose a PDF or image file.';
    void window.LAUseCases?.recordDocumentSelection(method, fileType, 'rejected');
    return;
  }
  if (file.size > 15 * 1024 * 1024) {
    documentPreview.hidden = false;
    documentError.textContent = 'This file is over 15 MB. Choose a smaller PDF or image.';
    void window.LAUseCases?.recordDocumentSelection(method, fileType, 'rejected');
    return;
  }

  selectedDocumentUrl = URL.createObjectURL(file);
  documentName.textContent = file.name;
  documentPreview.hidden = false;
  if (file.type === 'application/pdf') {
    openDocumentPdf.href = selectedDocumentUrl;
    documentPdfPreview.hidden = false;
  } else {
    documentImagePreview.src = selectedDocumentUrl;
    documentImagePreview.hidden = false;
  }
  void window.LAUseCases?.recordDocumentSelection(method, fileType, 'accepted');
}

noticeFileUpload.addEventListener('change', () => selectNoticeDocument(noticeFileUpload, noticeCameraCapture));
noticeCameraCapture.addEventListener('change', () => selectNoticeDocument(noticeCameraCapture, noticeFileUpload));
noticeCameraButton.addEventListener('click', () => noticeCameraCapture.click());
clearDocumentButton.addEventListener('click', clearSelectedDocument);
window.addEventListener('pagehide', () => {
  if (selectedDocumentUrl) URL.revokeObjectURL(selectedDocumentUrl);
});

function updateNoticeInput() {
  counter.textContent = `${noticeInput.value.length.toLocaleString()} / 5,000`;
  explainButton.disabled = noticeInput.value.length > 5000;
  sampleNotice.disabled = Boolean(noticeInput.value.trim());
  result.hidden = true;
}

noticeInput.addEventListener('input', updateNoticeInput);
sampleNotice.addEventListener('click', () => {
  noticeInput.value = 'Sample notice: Your SNAP benefits will be reduced on December 15. You may request a hearing. See the enclosed instructions for how to respond.';
  updateNoticeInput();
  noticeInput.focus();
});
updateNoticeInput();

function focusSection(section) {
  const target = section.querySelector('h1, h2, h3') || section;
  target.tabIndex = -1;
  target.focus({ preventScroll: true });
  section.scrollIntoView({ block: 'start' });
}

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
  const start = Math.max(text.lastIndexOf('.', index), text.lastIndexOf('\n', index)) + 1;
  const endCandidates = [text.indexOf('.', index), text.indexOf('\n', index)].filter((i) => i >= 0);
  const end = endCandidates.length ? Math.min(...endCandidates) + 1 : Math.min(text.length, index + 220);
  return text.slice(start, Math.min(end, start + 300)).trim();
}

explainButton.addEventListener('click', () => {
  const text = noticeInput.value.trim();
  const enteredDetails = checklistFields
    .map(([label, selector]) => [label, document.querySelector(selector).value.trim()])
    .filter(([, value]) => value);
  if (!text && !enteredDetails.length) {
    result.innerHTML = '<h3>Start with your checklist</h3><p>Fill in any details you can, paste a few lines from the notice, or do both. Remove personal details first.</p>';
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

  const detailsSummary = enteredDetails.length
    ? `<section class="result-checklist"><h4>Your notice checklist</h4>${enteredDetails.map(([label, value]) => `<div class="checklist-answer"><strong>${escapeHTML(label)}</strong><p>${escapeHTML(value)}</p></div>`).join('')}<p class="checklist-footnote">Dates and response instructions above are shown as you entered them. Check them against the complete notice.</p></section>`
    : '';
  const scanSummary = text
    ? `<div class="result-group"><strong>Possible decision words</strong>${list(decisionWords)}</div>
       <div class="result-group"><strong>Dates and time periods mentioned in the pasted text</strong>${deadlineIntro}${list([...dates, ...periods])}</div>
       <div class="result-group"><strong>Response words to look for</strong>${list(responseWords)}</div>
       ${dates[0] ? excerpt(dates[0]) : ''}
       <p class="result-warning"><strong>Please verify:</strong> This is a simple text scan, not an explanation of your case. It cannot tell which deadline applies or calculate a due date. Read the full notice and contact the agency or a qualified advocate to confirm.</p>`
    : '<p>Add a few lines from the notice if you would like the local scanner to look for decision words, dates, and response language.</p>';
  result.innerHTML = `<h3>${text ? 'Here’s what to review' : 'Your checklist summary'}</h3>${detailsSummary}${scanSummary}`;
  result.hidden = false;
  focusSection(result);
});

const responseType = document.querySelector('#response-type');
const responseRouteField = document.querySelector('#response-route-field');
const dssBuilder = document.querySelector('#dss-builder');
const unemploymentRoute = document.querySelector('#unemployment-route');
const housingRoute = document.querySelector('#housing-route');
const evictionAnswerRoute = document.querySelector('#eviction-answer-route');
const otherRoute = document.querySelector('#other-route');
const routeMessage = document.querySelector('#route-message');
const draftPreview = document.querySelector('#draft-preview');
const formStatus = document.querySelector('#form-status');
const noticeSection = document.querySelector('#understand');
const benefitIntake = document.querySelector('#benefit-intake');
const needFinder = document.querySelector('#need-finder');
const responseSection = document.querySelector('#prepare-response');
const notSureSection = document.querySelector('#not-sure-help');
const homeView = document.querySelector('#home-view');
const journeyView = document.querySelector('#journey-view');
const journeyRoutes = new Map([
  ['benefit-intake', benefitIntake],
  ['need-finder', needFinder],
  ['needs-from-benefits', needFinder],
  ['understand', noticeSection],
  ['notice-from-benefits', noticeSection],
  ['prepare-response', responseSection],
  ['housing-route', responseSection],
  ['eviction-answer', responseSection],
  ['dss-builder', responseSection],
  ['not-sure-help', notSureSection],
]);
const fixedResponseRoutes = new Map([['housing-route', 'housing'], ['eviction-answer', 'eviction-answer'], ['dss-builder', 'dss-hearing']]);
const dssFieldMap = window.CT_FORM_FIELD_MAPS?.['dss-hearing-letter-v1'];
const housingFieldMap = window.CT_FORM_FIELD_MAPS?.['housing-preparation-v1'];
const draftFields = (dssFieldMap?.fields || [])
  .filter(({ selector }) => selector !== '#notice-date' && selector !== '#action-date')
  .map(({ selector }) => selector);

function valueOf(selector) {
  return document.querySelector(selector).value.trim();
}

function mappedValue(fieldMap, key) {
  const field = fieldMap?.fields.find((item) => item.key === key);
  return field ? valueOf(field.selector) : '';
}

function placeholder(value, hint) {
  return value || `[${hint}]`;
}

function setBackLink(link, href, label) {
  link.href = href;
  link.querySelector('span').textContent = label;
}

function renderPage(moveFocus = true) {
  const fragment = window.location.hash.slice(1);
  const activeSection = journeyRoutes.get(fragment);
  for (const section of journeyView.children) section.hidden = section !== activeSection;
  homeView.hidden = Boolean(activeSection);
  journeyView.hidden = !activeSection;

  if (activeSection === needFinder) {
    const fromBenefits = fragment === 'needs-from-benefits';
    setBackLink(needFinder.querySelector('.back-link'), fromBenefits ? '#benefit-intake' : '#not-sure-help',
      fromBenefits ? 'Find benefits' : 'Choose a starting point');
  }
  if (activeSection === noticeSection) {
    const fromBenefits = fragment === 'notice-from-benefits';
    setBackLink(noticeSection.querySelector('.back-link'), fromBenefits ? '#benefit-intake' : '#start-here',
      fromBenefits ? 'Find benefits' : 'All tools');
  }
  if (activeSection === responseSection) {
    const fixedRoute = fixedResponseRoutes.get(fragment);
    if (fixedRoute) responseType.value = fixedRoute;
    else if (responseRouteField.hidden) responseType.value = '';
    showRoute();
    responseRouteField.hidden = Boolean(fixedRoute) && routeMessage.hidden;
    const heading = responseSection.querySelector('.journey-heading');
    heading.querySelector('h1').textContent = fixedRoute === 'eviction-answer' ? 'Fill the eviction answer form'
      : fixedRoute === 'housing' ? 'Prepare a housing packet'
      : fixedRoute === 'dss-hearing' && routeMessage.hidden ? 'Draft a DSS hearing letter'
      : 'Prepare a response';
    heading.querySelector('.journey-summary').textContent = fixedRoute === 'eviction-answer'
      ? 'Review the complaint, choose your own responses, and download a fillable copy of JD-HM-5.'
      : fixedRoute === 'housing'
      ? 'Organize your papers and questions so you can share them with a housing advocate.'
      : fixedRoute === 'dss-hearing' && routeMessage.hidden
        ? 'Gather your notice details and prepare a letter you can review on this device.'
        : 'Choose the issue to see official instructions and the preparation tools available.';
    setBackLink(heading.querySelector('.back-link'), fixedRoute ? '#start-here' : '#understand',
      fixedRoute ? 'All tools' : 'Notice helper');
  }

  const currentNav = activeSection || fragment === 'start-here' ? 'tools'
    : fragment === 'find-help' || fragment === 'about' ? 'support' : 'home';
  document.querySelectorAll('[data-nav]').forEach((link) => {
    if (link.dataset.nav === currentNav) link.setAttribute('aria-current', activeSection ? 'page' : 'location');
    else link.removeAttribute('aria-current');
  });

  const destination = activeSection || document.getElementById(fragment);
  if (moveFocus && destination) focusSection(destination);
}

document.querySelectorAll('[data-open-path]').forEach((link) => {
  link.addEventListener('click', () => {
    const path = link.dataset.openPath;
    if (path === 'notice') void window.LAUseCases?.record('notice_helper_opened', 'benefits');
    else void window.LAUseCases?.record('path_selected', path);
  });
});

document.querySelector('.skip-link').addEventListener('click', (event) => {
  event.preventDefault();
  focusSection([...journeyView.children].find((section) => !section.hidden) || homeView);
});

document.querySelectorAll('[data-step-flow]').forEach((flow) => {
  const steps = [...flow.querySelectorAll('[data-flow-step]')];
  const count = flow.querySelector('[data-step-count]');
  const progress = flow.querySelector('progress');

  flow.addEventListener('click', (event) => {
    const button = event.target.closest('[data-step-next], [data-step-back]');
    if (!button) return;
    const current = steps.indexOf(button.closest('[data-flow-step]'));
    const next = current + (button.hasAttribute('data-step-next') ? 1 : -1);
    steps[current].hidden = true;
    steps[next].hidden = false;
    count.textContent = `Step ${next + 1} of ${steps.length}`;
    progress.value = next + 1;
    focusSection(steps[next]);
  });
});

const benefitProgram = document.querySelector('#benefit-program');
const benefitProblem = document.querySelector('#benefit-problem');
const benefitMatchButton = document.querySelector('#match-benefit');
const benefitMatchPanel = document.querySelector('#benefit-match');
const benefitResources = {
  snap: { name: 'SNAP / food assistance', agency: 'DSS', title: 'Connecticut DSS benefits and support', url: 'https://portal.ct.gov/dss/find-benefits-and-support', detail: 'Start with DSS program information and follow the instructions for your specific notice or account.' },
  husky: { name: 'HUSKY Health / Medicaid', agency: 'DSS', title: 'HUSKY Health', url: 'https://portal.ct.gov/HUSKY', detail: 'Start with Connecticut’s HUSKY Health information. Use the contact instructions on your notice for questions about your case.' },
  energy: { name: 'Energy assistance', agency: 'DSS', title: 'Connecticut DSS benefits and support', url: 'https://portal.ct.gov/dss/find-benefits-and-support', detail: 'Start with DSS benefits and support information and check current energy assistance instructions.' },
  cash: { name: 'Cash assistance', agency: 'DSS', title: 'Connecticut DSS benefits and support', url: 'https://portal.ct.gov/dss/find-benefits-and-support', detail: 'Start with DSS benefits and support information and follow the instructions for your program and notice.' },
  unemployment: { name: 'Unemployment', agency: 'DOL', title: 'Connecticut DOL claimant appeal information', url: 'https://portal.ct.gov/dol/divisions/employment-security-appeals/filing-a-claimant-appeal-online', detail: 'Appeal steps can depend on the stage. Check the decision and use the DOL instructions that match it.' },
  other: { name: 'Another program / not sure', agency: '', title: '211 Connecticut service directory', url: 'https://www.211ct.org/', detail: 'If this is not a DSS program, use the agency name on your paperwork to find its official contact instructions. You can also browse community support resources below.' },
};

function renderBenefitMatch() {
  const resource = benefitResources[benefitProgram.value];
  const issue = benefitProblem.options[benefitProblem.selectedIndex]?.textContent;
  if (!resource || !benefitProblem.value) {
    document.querySelector('#benefit-error').textContent = 'Choose the closest program and situation to see a starting point.';
    return;
  }
  const issueCodes = { apply: 'apply', renew: 'renewal', documents: 'documents', change: 'change', denial: 'denial_overpayment', unsure: 'unsure' };
  void window.LAUseCases?.record('benefit_match', 'benefits', benefitProgram.value, issueCodes[benefitProblem.value] || 'unsure');
  document.querySelector('#benefit-error').textContent = '';
  benefitMatchPanel.replaceChildren();
  const title = document.createElement('h3');
  title.textContent = `A starting point for ${resource.name}`;
  const summary = document.createElement('p');
  summary.textContent = `You said: ${issue}. ${resource.detail}`;
  const link = document.createElement('a');
  link.href = resource.url;
  link.target = '_blank';
  link.rel = 'noreferrer';
  link.textContent = `${resource.title} ↗`;
  link.addEventListener('click', () => void window.LAUseCases?.record('resource_opened', 'benefits', benefitProgram.value));
  const actions = document.createElement('div');
  actions.className = 'benefit-match-actions';
  const noticeButton = document.createElement('a');
  noticeButton.className = 'button button-dark';
  noticeButton.href = '#notice-from-benefits';
  noticeButton.textContent = 'I have a letter to look at';
  noticeButton.addEventListener('click', () => {
    void window.LAUseCases?.record('notice_helper_opened', 'benefits', benefitProgram.value, issueCodes[benefitProblem.value] || 'unsure');
    document.querySelector('#agency-name').value = resource.agency;
    const programSelect = document.querySelector('#program-name');
    const programValues = { snap: 'SNAP / food assistance', husky: 'HUSKY / Medicaid', energy: 'Energy assistance', cash: 'Cash assistance', unemployment: 'Unemployment', other: 'Other' };
    programSelect.value = programValues[benefitProgram.value] || 'Not sure';
  });
  const resourcesLink = document.createElement('a');
  resourcesLink.href = '#find-help';
  resourcesLink.className = 'text-button';
  resourcesLink.textContent = 'Browse support resources';
  actions.append(noticeButton, resourcesLink);
  benefitMatchPanel.append(title, summary, link, actions);
  benefitMatchPanel.hidden = false;
  focusSection(benefitMatchPanel);
}

function updateBenefitMatchButton() {
  benefitMatchButton.disabled = !benefitProgram.value || !benefitProblem.value;
  benefitMatchPanel.hidden = true;
}
benefitProgram.addEventListener('change', updateBenefitMatchButton);
benefitProblem.addEventListener('change', updateBenefitMatchButton);
benefitMatchButton.addEventListener('click', renderBenefitMatch);
updateBenefitMatchButton();

const needBoxes = [...document.querySelectorAll('.need-options input[type="checkbox"]')];
const needMatchButton = document.querySelector('#show-need-matches');
const needResults = document.querySelector('#need-results');
const needCategoryLabels = {
  basic_needs: 'Food or basic expenses',
  health: 'Health coverage or care',
  housing: 'Housing, rent, or eviction help',
  utilities: 'Energy or utility bills',
  income_work: 'Income, unemployment, or work support',
  family: 'Child care or family support',
  safety: 'Safety or crisis support',
  specialized: 'Disability, veteran, or other support',
};
const needToCatalogCategories = {
  basic_needs: ['basic_needs'],
  health: ['health'],
  housing: ['housing'],
  utilities: ['utilities'],
  income_work: ['income_work'],
  family: ['family'],
  safety: ['safety'],
  specialized: ['specialized', 'family'],
};
const needToAnalyticsTopic = {
  basic_needs: 'basic_needs', health: 'health', housing: 'housing_utilities', utilities: 'housing_utilities',
  income_work: 'income_work', family: 'family_safety', safety: 'family_safety', specialized: 'specialized',
};

needBoxes.forEach((box) => box.addEventListener('change', () => {
  needMatchButton.disabled = !needBoxes.some((item) => item.checked);
  needResults.hidden = true;
}));

needMatchButton.addEventListener('click', () => {
  const chosenNeeds = needBoxes.filter((box) => box.checked).map((box) => box.value);
  const records = window.CT_RESOURCE_RECORDS || [];
  needResults.replaceChildren();
  const intro = document.createElement('p');
  intro.className = 'need-result-intro';
  intro.textContent = 'These are programs and support organizations to check based on the areas you chose. This is not an eligibility decision; each provider can explain its current rules.';
  needResults.append(intro);

  for (const need of chosenNeeds) {
    void window.LAUseCases?.record('benefit_match', 'benefits', needToAnalyticsTopic[need], 'unsure');
    const matchingRecords = records.filter((record) => needToCatalogCategories[need]?.includes(record.category));
    const group = document.createElement('section');
    group.className = 'need-result-group';
    const heading = document.createElement('h3');
    heading.textContent = needCategoryLabels[need];
    group.append(heading);
    const list = document.createElement('div');
    list.className = 'need-result-list';
    for (const record of matchingRecords) {
      const item = document.createElement('article');
      item.className = 'need-result-item';
      const title = document.createElement('h4');
      title.textContent = record.name;
      const description = document.createElement('p');
      description.textContent = record.description;
      const link = document.createElement('a');
      link.href = record.url;
      link.target = '_blank';
      link.rel = 'noreferrer';
      link.textContent = 'Open starting resource ↗';
      link.addEventListener('click', () => void window.LAUseCases?.record('resource_opened', 'benefits', needToAnalyticsTopic[need]));
      item.append(title, description, link);
      list.append(item);
    }
    group.append(list);
    needResults.append(group);
  }

  const moreHelp = document.createElement('p');
  moreHelp.className = 'need-result-note';
  moreHelp.textContent = 'To estimate eligibility, a trusted program screener or agency may need personal details such as household size and income. Liberty Ascent does not collect or transmit those details in this finder.';
  needResults.append(moreHelp);
  needResults.hidden = false;
  focusSection(needResults);
});
document.querySelectorAll('[data-analytics-topic]').forEach((link) => link.addEventListener('click', () => {
  void window.LAUseCases?.record('resource_opened', 'benefits', link.dataset.analyticsTopic);
}));

const housingFields = (housingFieldMap?.fields || []).map(({ label, selector }) => [label, selector]);

function buildHousingPacket() {
  const answers = housingFields.map(([label, selector]) => `${label}:\n${valueOf(selector) || '(Not provided)'}`);
  const evidence = [...document.querySelectorAll('input[name="housing-evidence"]:checked')].map((input) => input.value);
  return [
    'LIBERTY ASCENT: HOUSING ISSUE PREPARATION PACKET',
    'For discussion with a housing attorney, advocate, court self-help resource, or service provider.',
    '',
    'This is your own summary, not a legal filing or legal advice. Confirm every fact and date against the original papers. Do not rely on this packet to calculate a deadline.',
    '',
    ...answers,
    '',
    'Papers or evidence available:',
    evidence.length ? evidence.map((item) => `☐ ${item}`).join('\n') : '(None selected)',
    '',
    'Before contacting help, gather copies of the papers selected above if available. Keep originals safe. Ask the helper what to do next and how soon. Do not delay contacting help while completing this packet.',
  ].join('\n');
}

function refreshHousingPacket() {
  document.querySelector('#housing-packet').textContent = buildHousingPacket();
}

function buildDssDraft() {
  const name = placeholder(mappedValue(dssFieldMap, 'full_name'), 'Your full name');
  const address = placeholder(mappedValue(dssFieldMap, 'mailing_address'), 'Your mailing address');
  const caseId = placeholder(mappedValue(dssFieldMap, 'case_id'), 'Your DSS client or case ID');
  const phone = mappedValue(dssFieldMap, 'phone');
  const program = placeholder(mappedValue(dssFieldMap, 'program'), 'DSS program');
  const noticeDate = placeholder(mappedValue(dssFieldMap, 'notice_date'), 'Date shown on the notice');
  const actionDate = placeholder(mappedValue(dssFieldMap, 'action_date'), 'Action date shown on the notice');
  const decision = placeholder(mappedValue(dssFieldMap, 'decision'), 'Describe the DSS action or decision');
  const reason = placeholder(mappedValue(dssFieldMap, 'reason'), 'Explain in your own words why you disagree');
  const request = mappedValue(dssFieldMap, 'requested_change');

  return `${name}\n${address}${phone ? `\n${phone}` : ''}\n\n${mappedValue(dssFieldMap, 'letter_date') || '[Date you sign this letter]'}\n\nDepartment of Social Services\nOffice of Legal Counsel, Regulations and Administrative Hearings\n55 Farmington Avenue\nHartford, CT 06105\n\nSubject: Request for a fair hearing\nDSS client or case ID: ${caseId}\nProgram: ${program}\n\nDear Hearing Office:\n\nI am requesting a fair hearing to review this DSS action or decision: ${decision}\n\nThe notice date is ${noticeDate}. The action or change date shown on the notice is ${actionDate}.\n\nI disagree because:\n${reason}${request ? `\n\nI am asking DSS to review or change:\n${request}` : ''}\n\nPlease send hearing information to my mailing address above.\n\nSincerely,\n\n${name}\n\nSignature: ____________________________________\nDate: _________________________________________\n`;
}

function refreshDraft() {
  draftPreview.textContent = buildDssDraft();
  formStatus.textContent = '';
}

function showRoute() {
  dssBuilder.hidden = true;
  unemploymentRoute.hidden = true;
  housingRoute.hidden = true;
  evictionAnswerRoute.hidden = true;
  otherRoute.hidden = true;
  routeMessage.hidden = true;
  routeMessage.textContent = '';
  formStatus.textContent = '';

  const route = responseType.value;
  const agency = valueOf('#agency-name').toLowerCase();
  const program = valueOf('#program-name').toLowerCase();
  const dssMismatch = agency.includes('dol') || agency.includes('labor') || program.includes('unemployment');
  const dolMismatch = agency.includes('dss') || program.includes('snap') || program.includes('husky') || program.includes('cash assistance');

  if (!route) return;
  if (route === 'dss-hearing' && dssMismatch) {
    routeMessage.innerHTML = '<strong>Check the agency and program:</strong> Your checklist mentions Labor or unemployment, while this draft is only for DSS benefit hearings. Choose the unemployment path or confirm the notice is from DSS.';
    routeMessage.hidden = false;
    otherRoute.hidden = false;
    return;
  }
  if (route === 'dol-appeal' && dolMismatch) {
    routeMessage.innerHTML = '<strong>Check the agency and program:</strong> Your checklist mentions DSS benefits, while this route is only for Connecticut unemployment appeals. Choose the DSS hearing path or confirm the notice is from DOL.';
    routeMessage.hidden = false;
    otherRoute.hidden = false;
    return;
  }

  if (route === 'dss-hearing') {
    dssBuilder.hidden = false;
    refreshDraft();
  } else if (route === 'dol-appeal') {
    unemploymentRoute.hidden = false;
  } else if (route === 'housing') {
    housingRoute.hidden = false;
    refreshHousingPacket();
  } else if (route === 'eviction-answer') {
    evictionAnswerRoute.hidden = false;
  } else {
    otherRoute.hidden = false;
  }
}

function renderHm5ParagraphQuestions() {
  const fieldMap = window.CT_FORM_FIELD_MAPS?.['ct-jd-hm-5-rev-1-26-v1'];
  const container = document.querySelector('#hm5-paragraph-responses');
  if (!fieldMap || !container) return;
  const nodes = fieldMap.responseGroups.map((group, index) => {
    const fieldset = document.createElement('fieldset');
    fieldset.className = 'hm5-paragraph-question';
    const legend = document.createElement('legend');
    legend.textContent = group.label;
    fieldset.append(legend);
    const options = document.createElement('div');
    options.className = 'evidence-grid';
    for (const [value, label] of [['agree', 'Agree'], ['disagree', 'Disagree'], ['unknown', 'Do not know']]) {
      const option = document.createElement('label');
      const input = document.createElement('input');
      input.type = 'radio';
      input.name = `hm5-paragraph-${index + 1}`;
      input.value = value;
      option.append(input, document.createTextNode(` ${label}`));
      options.append(option);
    }
    fieldset.append(options);
    return fieldset;
  });
  container.replaceChildren(...nodes);
}
renderHm5ParagraphQuestions();
for (const [selector, maximum] of [
  ['#hm5-case-name', 300], ['#hm5-docket-number', 100], ['#hm5-rent-offered-date', 100],
  ['#hm5-code-violations', 4000], ['#hm5-violation-notice-date', 100], ['#hm5-fair-rent-date', 100],
  ['#hm5-additional-reasons', 4000], ['#hm5-service-date', 100], ['#hm5-service-recipients', 4000],
  ['#hm5-signer-name', 300], ['#hm5-signer-date', 100], ['#hm5-signer-address', 600], ['#hm5-signer-phone', 100],
]) document.querySelector(selector).maxLength = maximum;

function loadBrowserScript(src) {
  return new Promise((resolve, reject) => {
    const script = document.createElement('script');
    script.src = src;
    script.onload = resolve;
    script.onerror = () => reject(new Error('The local PDF tools could not be loaded.'));
    document.head.append(script);
  });
}

function clearHm5Answers() {
  const fieldMap = window.CT_FORM_FIELD_MAPS?.['ct-jd-hm-5-rev-1-26-v1'];
  fieldMap?.fieldGroups.forEach(({ selector }) => {
    const field = document.querySelector(selector);
    if (!field) return;
    if (field.type === 'checkbox') field.checked = false;
    else field.value = '';
  });
  document.querySelectorAll('input[name^="hm5-paragraph-"]').forEach((input) => { input.checked = false; });
  // The recovery code opens a saved copy of the same answers, so it must not stay on a shared device.
  document.querySelector('#hm5-recovery-code').value = '';
  document.querySelector('#hm5-recovery-input').value = '';
  document.querySelector('#hm5-retrieve-status').textContent = '';
  document.querySelector('#hm5-vault-result').hidden = true;
  document.querySelector('#hm5-status').textContent = 'All JD-HM-5 answers and any recovery code were cleared from this page. A record you saved stays saved until it expires or you delete it with its code.';
}

document.querySelector('#clear-hm5').addEventListener('click', clearHm5Answers);
document.querySelector('#download-hm5').addEventListener('click', async () => {
  const button = document.querySelector('#download-hm5');
  const status = document.querySelector('#hm5-status');
  const fieldMap = window.CT_FORM_FIELD_MAPS?.['ct-jd-hm-5-rev-1-26-v1'];
  if (!fieldMap) {
    status.textContent = 'The field map is unavailable. You can open the official Judicial Branch source to complete the form directly.';
    return;
  }
  button.disabled = true;
  status.textContent = 'Preparing your PDF on this device…';
  try {
    if (!window.fontkit) await loadBrowserScript('vendor/fontkit.umd.min.js');
    if (!window.PDFLib) await loadBrowserScript('vendor/pdf-lib.min.js');
    const source = await fetch(fieldMap.sourceFile, { cache: 'no-store', credentials: 'same-origin' });
    if (!source.ok) throw new Error('The official form copy could not be loaded.');
    const pdf = await window.PDFLib.PDFDocument.load(await source.arrayBuffer(), { updateMetadata: false });
    pdf.registerFontkit(window.fontkit);
    const fontResponse = await fetch('vendor/fonts/DejaVuSans.ttf', { cache: 'force-cache', credentials: 'same-origin' });
    if (!fontResponse.ok) throw new Error('The local form font could not be loaded.');
    const formFont = await pdf.embedFont(await fontResponse.arrayBuffer(), { subset: true });
    const form = pdf.getForm();
    for (const fieldMapItem of fieldMap.fieldGroups) {
      const input = document.querySelector(fieldMapItem.selector);
      if (!input) continue;
      if (input.type === 'checkbox') {
        if (input.checked) form.getCheckBox(fieldMapItem.pdfField).check();
      } else if (input.value.trim()) {
        form.getTextField(fieldMapItem.pdfField).setText(input.value.trim());
      }
    }
    for (const group of fieldMap.responseGroups) {
      const selected = document.querySelector(group.selector);
      if (selected?.value && group.choices[selected.value]) form.getCheckBox(group.choices[selected.value]).check();
    }
    form.updateFieldAppearances(formFont);
    const bytes = await pdf.save({ useObjectStreams: false });
    const url = URL.createObjectURL(new Blob([bytes], { type: 'application/pdf' }));
    const link = document.createElement('a');
    link.href = url;
    link.download = 'liberty-ascent-JD-HM-5-answer.pdf';
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    status.textContent = 'The filled PDF was created on this device. Review every answer, add your signature yourself, and confirm current filing instructions with the court or a housing advocate.';
  } catch (error) {
    status.textContent = 'The PDF could not be filled. Your answers remain on this device. Open the official form source or try again after confirming the PDF copy is available.';
  } finally {
    button.disabled = false;
  }
});

const hm5VaultConsent = document.querySelector('#hm5-vault-consent');
const saveHm5Record = document.querySelector('#save-hm5-record');
hm5VaultConsent.addEventListener('change', () => { saveHm5Record.disabled = !hm5VaultConsent.checked; });

function collectHm5Answers() {
  const fieldMap = window.CT_FORM_FIELD_MAPS['ct-jd-hm-5-rev-1-26-v1'];
  const answers = Object.fromEntries(fieldMap.fieldGroups.map(({ key, selector }) => {
    const input = document.querySelector(selector);
    return [key, input.type === 'checkbox' ? input.checked : input.value.trim()];
  }));
  for (const group of fieldMap.responseGroups) answers[group.key] = document.querySelector(group.selector)?.value || '';
  return answers;
}

function applyHm5Answers(answers) {
  const fieldMap = window.CT_FORM_FIELD_MAPS['ct-jd-hm-5-rev-1-26-v1'];
  for (const { key, selector } of fieldMap.fieldGroups) {
    if (!Object.hasOwn(answers, key)) continue;
    const input = document.querySelector(selector);
    if (input.type === 'checkbox') input.checked = answers[key] === true;
    else input.value = String(answers[key] || '').slice(0, input.maxLength > 0 ? input.maxLength : 4000);
  }
  for (const group of fieldMap.responseGroups) {
    const answer = answers[group.key];
    if (['agree', 'disagree', 'unknown'].includes(answer)) {
      const questionNumber = group.key.slice('paragraph_'.length);
      const input = [...document.querySelectorAll(`input[name="hm5-paragraph-${questionNumber}"]`)].find((option) => option.value === answer);
      if (input) input.checked = true;
    }
  }
}

saveHm5Record.addEventListener('click', async () => {
  const status = document.querySelector('#hm5-status');
  const result = document.querySelector('#hm5-vault-result');
  if (!hm5VaultConsent.checked || !window.LAFormVault) return;
  saveHm5Record.disabled = true;
  status.textContent = 'Encrypting and saving the case record…';
  try {
    const record = await window.LAFormVault.save({ schemaVersion: 1, formId: 'JD-HM-5', revision: '1-26', answers: collectHm5Answers() });
    document.querySelector('#hm5-recovery-code').value = record.recoveryCode;
    document.querySelector('#hm5-vault-expiry').textContent = `This encrypted record expires ${new Date(record.expiresAt * 1000).toLocaleString()}. Save the recovery code now; the site does not keep a copy.`;
    result.hidden = false;
    status.textContent = 'Encrypted case record saved. It was not included in analytics.';
    hm5VaultConsent.checked = false;
  } catch (error) {
    status.textContent = error.message || 'The encrypted case record could not be saved. Your answers remain in this browser.';
  } finally {
    saveHm5Record.disabled = !hm5VaultConsent.checked;
  }
});

document.querySelector('#copy-hm5-recovery').addEventListener('click', async () => {
  const code = document.querySelector('#hm5-recovery-code').value;
  try {
    await navigator.clipboard.writeText(code);
    document.querySelector('#hm5-vault-expiry').textContent = 'Recovery code copied. Store it somewhere private; the site does not keep a copy.';
  } catch {
    document.querySelector('#hm5-vault-expiry').textContent = 'Copy is unavailable here. Select the recovery code and copy it manually.';
  }
});

document.querySelector('#download-hm5-recovery').addEventListener('click', () => {
  const code = document.querySelector('#hm5-recovery-code').value;
  if (!code) return;
  const url = URL.createObjectURL(new Blob([`Liberty Ascent encrypted case recovery code\n\n${code}\n\nKeep this code private. Anyone with it can decrypt the case record. It expires after 30 days.\n`], { type: 'text/plain;charset=utf-8' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = 'liberty-ascent-case-recovery-code.txt';
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
});

document.querySelector('#load-hm5-record').addEventListener('click', async () => {
  const code = document.querySelector('#hm5-recovery-input').value;
  const status = document.querySelector('#hm5-retrieve-status');
  status.textContent = 'Unlocking encrypted record…';
  try {
    const saved = await window.LAFormVault.load(code);
    if (saved.payload.schemaVersion !== 1 || saved.payload.formId !== 'JD-HM-5' || !saved.payload.answers) throw new Error('That recovery code is for a different form version or record.');
    applyHm5Answers(saved.payload.answers);
    status.textContent = `Answers decrypted in this browser. Review every field before using it. Record expires ${new Date(saved.expiresAt * 1000).toLocaleString()}.`;
  } catch (error) {
    status.textContent = error.message || 'The case record could not be unlocked.';
  }
});

document.querySelector('#delete-hm5-record').addEventListener('click', async () => {
  const code = document.querySelector('#hm5-recovery-input').value;
  const status = document.querySelector('#hm5-retrieve-status');
  if (!code || !window.confirm('Permanently delete the encrypted case record? This cannot be undone.')) return;
  status.textContent = 'Deleting the encrypted record…';
  try {
    await window.LAFormVault.remove(code);
    document.querySelector('#hm5-recovery-input').value = '';
    status.textContent = 'The encrypted case record was deleted.';
  } catch (error) {
    status.textContent = error.message || 'The case record could not be deleted.';
  }
});

responseType.addEventListener('change', () => {
  responseRouteField.hidden = false;
  showRoute();
});
['#agency-name', '#program-name'].forEach((selector) => {
  document.querySelector(selector).addEventListener('change', () => {
    showRoute();
  });
});
['#notice-date', '#action-date'].forEach((selector) => {
  document.querySelector(selector).addEventListener('input', () => {
    if (!dssBuilder.hidden) refreshDraft();
  });
});
draftFields.forEach((selector) => {
  document.querySelector(selector).addEventListener('input', refreshDraft);
});

housingFields.forEach(([, selector]) => {
  const field = document.querySelector(selector);
  field.addEventListener(field.tagName === 'SELECT' ? 'change' : 'input', refreshHousingPacket);
});
document.querySelectorAll('input[name="housing-evidence"]').forEach((input) => input.addEventListener('change', refreshHousingPacket));
const housingIssueCodes = {
  'Eviction notice or notice to quit': 'eviction_notice',
  'Summons, complaint, or court papers': 'court_papers',
  'Lockout or loss of access': 'lockout',
  'Repairs, conditions, or utilities': 'repairs',
  'Rent, fees, or payment dispute': 'rent_dispute',
  'Subsidy or voucher issue': 'subsidy',
  'Need a place to stay': 'shelter',
  'Other housing problem': 'other',
};
document.querySelector('#download-housing').addEventListener('click', () => {
  const file = new Blob([buildHousingPacket()], { type: 'text/plain;charset=utf-8' });
  const url = URL.createObjectURL(file);
  const link = document.createElement('a');
  link.href = url;
  link.download = 'liberty-ascent-housing-preparation.txt';
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  void window.LAUseCases?.record('housing_packet_downloaded', 'housing', 'housing_utilities', housingIssueCodes[valueOf('#housing-issue')] || 'unsure');
  document.querySelector('#housing-status').textContent = 'Packet downloaded to this device. Check it carefully before sharing.';
});
document.querySelector('#print-housing').addEventListener('click', () => {
  void window.LAUseCases?.record('housing_packet_printed', 'housing', 'housing_utilities', housingIssueCodes[valueOf('#housing-issue')] || 'unsure');
  window.print();
});

document.querySelector('#copy-draft').addEventListener('click', async () => {
  try {
    await navigator.clipboard.writeText(draftPreview.textContent);
    formStatus.textContent = 'Draft copied. Review it before you use it.';
  } catch {
    formStatus.textContent = 'Copy is unavailable here. Select the draft text and copy it manually.';
  }
});

document.querySelector('#download-draft').addEventListener('click', () => {
  const file = new Blob([draftPreview.textContent], { type: 'text/plain;charset=utf-8' });
  const url = URL.createObjectURL(file);
  const link = document.createElement('a');
  link.href = url;
  link.download = 'liberty-ascent-hearing-request-draft.txt';
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  formStatus.textContent = 'Draft downloaded to this device. Review it and fill every bracketed blank.';
});

document.querySelector('#print-draft').addEventListener('click', () => window.print());
document.querySelector('#clear-dss-fields').addEventListener('click', () => {
  dssFieldMap?.fields.forEach(({ selector }) => {
    const field = document.querySelector(selector);
    if (field) field.value = '';
  });
  refreshDraft();
  formStatus.textContent = 'Your DSS draft details were cleared from this page.';
});

document.querySelector('#clear-housing-fields').addEventListener('click', () => {
  housingFieldMap?.fields.forEach(({ selector }) => {
    const field = document.querySelector(selector);
    if (field) field.value = '';
  });
  document.querySelectorAll('input[name="housing-evidence"]').forEach((input) => { input.checked = false; });
  refreshHousingPacket();
  document.querySelector('#housing-status').textContent = 'Your housing details were cleared from this page.';
});

document.querySelector('#clear-button').addEventListener('click', () => {
  clearSelectedDocument();
  noticeInput.value = '';
  checklistFields.forEach(([, selector]) => { document.querySelector(selector).value = ''; });
  updateNoticeInput();
  result.replaceChildren();
  responseType.value = '';
  draftFields.forEach((selector) => { document.querySelector(selector).value = ''; });
  housingFields.forEach(([, selector]) => { document.querySelector(selector).value = ''; });
  document.querySelectorAll('input[name="housing-evidence"]').forEach((input) => { input.checked = false; });
  document.querySelector('#housing-status').textContent = '';
  showRoute();
  refreshDraft();
  refreshHousingPacket();
  noticeInput.focus();
});

const interestLabels = {
  understand_notice: 'Understand a notice or letter',
  find_benefits: 'Explore benefits or rights',
  prepare_response: 'Prepare a response',
  find_help: 'Find local support',
  explore: 'Explore Liberty Ascent',
};
const interestButtons = [...document.querySelectorAll('.interest-choice')];
const interestStatus = document.querySelector('#interest-status');
const interestTally = document.querySelector('#interest-tally');
let interestSubmittedOnPage = false;

function renderInterestTally(data) {
  const totals = Object.fromEntries(Object.keys(interestLabels).map((category) => [category, Number(data.totals?.[category]) || 0]));
  const totalSelections = Object.values(totals).reduce((sum, count) => sum + count, 0);
  interestTally.replaceChildren();

  const headline = document.createElement('p');
  headline.className = 'interest-popular';
  if (totalSelections === 0) {
    headline.textContent = 'No category selections yet.';
  } else {
    const highest = Math.max(...Object.values(totals));
    const leaders = Object.keys(totals).filter((category) => totals[category] === highest).map((category) => interestLabels[category]);
    headline.textContent = `Most selected ${leaders.length === 1 ? 'use' : 'uses'}: ${leaders.join(' · ')} (${highest} ${highest === 1 ? 'selection' : 'selections'})`;
  }
  interestTally.append(headline);

  const monthTotal = Object.values(data.monthly ?? {}).reduce((sum, count) => sum + (Number(count) || 0), 0);
  const monthSummary = document.createElement('p');
  monthSummary.className = 'interest-month-total';
  monthSummary.textContent = `This month (${data.month} UTC): ${monthTotal} ${monthTotal === 1 ? 'selection' : 'selections'}.`;
  interestTally.append(monthSummary);

  const list = document.createElement('ul');
  list.className = 'interest-count-list';
  for (const [category, label] of Object.entries(interestLabels)) {
    const item = document.createElement('li');
    const name = document.createElement('span');
    name.textContent = label;
    const count = document.createElement('strong');
    count.textContent = String(totals[category]);
    item.append(name, count);
    list.append(item);
  }
  interestTally.append(list);
  interestTally.hidden = false;
}

async function refreshInterestTally() {
  try {
    const response = await fetch('/api/interest', {
      headers: { Accept: 'application/json' },
      credentials: 'omit',
      referrerPolicy: 'no-referrer',
    });
    if (!response.ok) throw new Error('Analytics is not connected.');
    const data = await response.json();
    renderInterestTally(data);
    interestStatus.textContent = 'Aggregate selections across all months. This counts submissions, not unique people.';
    return true;
  } catch {
    interestStatus.textContent = 'Live counting is not connected in this preview. No reason has been recorded.';
    return false;
  }
}

interestButtons.forEach((button) => {
  button.addEventListener('click', async () => {
    if (interestSubmittedOnPage) return;
    interestButtons.forEach((choice) => { choice.disabled = true; });
    interestStatus.textContent = 'Sending only your selected category…';
    try {
      const response = await fetch('/api/interest', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ category: button.dataset.category }),
        credentials: 'omit',
        referrerPolicy: 'no-referrer',
      });
      if (!response.ok) throw new Error('The aggregate database is not connected.');
      interestSubmittedOnPage = true;
      button.setAttribute('aria-pressed', 'true');
      interestStatus.textContent = 'Thank you. One anonymous category selection was counted.';
      await refreshInterestTally();
      interestStatus.textContent = 'Thank you. One anonymous category selection was counted. Totals are submissions, not unique people.';
    } catch {
      interestButtons.forEach((choice) => { choice.disabled = false; });
      interestStatus.textContent = 'The database is not connected, so your choice was not recorded.';
    }
  });
});

const interestDisclosure = document.querySelector('#site-interest');
interestDisclosure.addEventListener('toggle', function loadTally() {
  if (!interestDisclosure.open) return;
  interestDisclosure.removeEventListener('toggle', loadTally);
  void refreshInterestTally();
});

// Existing catalog links use query parameters. Normalize them to shareable routes.
const entryUrl = new URL(window.location.href);
const existingForm = new Map([['dss-hearing', 'dss-builder'], ['housing-prep', 'housing-route'], ['eviction-answer', 'eviction-answer']]);
const existingPath = new Map([['benefits', 'benefit-intake'], ['housing', 'housing-route']]);
const mappedForm = existingForm.get(entryUrl.searchParams.get('form'));
const mappedPath = existingPath.get(entryUrl.searchParams.get('path'));
if (mappedForm || mappedPath) {
  entryUrl.hash = mappedForm || mappedPath;
  entryUrl.searchParams.delete('form');
  entryUrl.searchParams.delete('path');
  history.replaceState(null, '', entryUrl);
}
window.addEventListener('hashchange', () => renderPage());
renderPage(Boolean(window.location.hash));
