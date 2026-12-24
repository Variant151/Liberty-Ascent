import { frequencies, skipped, unknown } from './validation.mjs';

export function element(tag, value, className) {
  const node = document.createElement(tag);
  if (value != null) node.textContent = value;
  if (className) node.className = className;
  return node;
}

export function button(label, action, variant = 'outline') {
  const node = element('button', label, variant === 'text' ? 'text-button' : `button button-${variant}`);
  node.type = 'button';
  node.addEventListener('click', action);
  return node;
}

const maxPills = 8;
const noAnswer = { [unknown]: 'Not sure' };

export function selectField(label, options, value, placeholder = 'Choose an answer') {
  const wrapper = element('label');
  const input = element('select');
  input.autocomplete = 'off';
  input.setAttribute('aria-label', label);
  input.append(new Option(placeholder, ''));
  for (const [key, name] of Object.entries(options)) input.append(new Option(name, key));
  input.value = value ?? '';
  wrapper.append(element('span', label), input);
  return { wrapper, input };
}

function inputField(label, type, value, rules = {}) {
  const wrapper = element('label', label);
  const input = element('input');
  input.autocomplete = 'off';
  input.type = type;
  input.value = value ?? '';
  for (const rule of ['min', 'max', 'step', 'pattern']) {
    if (rules[rule] != null) input.setAttribute(rule, rules[rule]);
  }
  wrapper.append(input);
  return { wrapper, input };
}

function nonAnswer(value) {
  return value === unknown || value === skipped;
}

function grouped(question, ...children) {
  const node = element('fieldset', null, 'question-fieldset');
  node.append(element('legend', question.label), ...children);
  return node;
}

let nextName = 0;

// "Not sure" is an answer; leaving a field blank skips it.
function addNonAnswer(field, previous, read) {
  const { wrapper, input } = inputField('Not sure', 'checkbox');
  wrapper.className = 'not-sure';
  wrapper.prepend(input);
  input.checked = previous === unknown;
  field.hidden = input.checked;
  input.addEventListener('change', () => { field.hidden = input.checked; });
  return { wrapper, input, read: () => (input.checked ? unknown : read()) };
}

/** Tap-sized options for short lists. */
function pills(question, previous) {
  const name = `choice-${nextName += 1}`;
  const list = element('div', null, 'choice-pills');
  const options = { ...question.options, [unknown]: 'Not sure' };
  const inputs = Object.entries(options).map(([key, label]) => {
    const { wrapper, input } = inputField(label, 'radio');
    wrapper.className = `choice-pill${key === unknown ? ' choice-unsure' : ''}`;
    wrapper.prepend(input);
    input.name = name;
    input.value = key;
    input.checked = previous === key;
    list.append(wrapper);
    return input;
  });
  const reset = button('Clear', () => {
    for (const input of inputs) input.checked = false;
    reset.hidden = true;
    inputs[0].focus();
    inputs[0].dispatchEvent(new Event('change', { bubbles: true }));
  }, 'text');
  reset.setAttribute('aria-label', `Clear answer: ${question.label}`);
  reset.classList.add('choice-clear');
  const chosen = () => inputs.find(input => input.checked);
  reset.hidden = !chosen();
  list.addEventListener('change', () => { reset.hidden = !chosen(); });
  list.append(reset);
  return {
    node: grouped(question, list),
    read: () => chosen()?.value ?? skipped,
    focus: () => (chosen() ?? inputs[0]).focus(),
  };
}

function multichoice(question, previous) {
  const list = element('div', null, 'assessment-choices');
  const choices = Object.entries(question.options).map(([key, label]) => {
    const { wrapper, input } = inputField(label, 'checkbox');
    wrapper.className = 'assessment-choice';
    input.value = key;
    input.checked = Array.isArray(previous) && previous.includes(key);
    wrapper.prepend(input);
    list.append(wrapper);
    return input;
  });
  const exclusive = question.validation?.exclusive ?? [];
  list.addEventListener('change', event => {
    const current = event.target;
    if (!exclusive.length || !current.checked) return;
    const isExclusive = exclusive.includes(current.value);
    for (const choice of choices) {
      if (choice !== current && (isExclusive || exclusive.includes(choice.value))) choice.checked = false;
    }
  });
  const status = addNonAnswer(list, previous, () => {
    const answers = choices.filter(choice => choice.checked).map(choice => choice.value);
    return answers.length ? answers : skipped;
  });
  return { node: grouped(question, list, status.wrapper), read: status.read, focus: () => (list.hidden ? status.input : choices[0])?.focus() };
}

function readNumber(input) {
  return !input.value && !input.validity.badInput ? undefined : input.valueAsNumber;
}

function numericRules(question, decimal) {
  return { min: 0, step: decimal ? 0.01 : 1, ...question.validation };
}

function scalar(question, previous) {
  const rules = question.validation ?? {};
  const numeric = question.type === 'integer' || question.type === 'money';
  const decimal = question.type === 'money';
  const type = numeric ? 'number' : question.type === 'zip' ? 'text' : question.type;
  const { wrapper, input } = inputField(decimal ? 'Approximate amount in dollars' : {
    date: 'Date', integer: 'Number', month: 'Month', zip: 'Five-digit ZIP code',
  }[question.type], type, nonAnswer(previous) ? undefined : previous, numeric ? numericRules(question, decimal) : rules);
  if (numeric || question.type === 'zip') input.inputMode = decimal ? 'decimal' : 'numeric';
  if (question.type === 'zip') input.maxLength = 5;
  const status = addNonAnswer(wrapper, previous, () => {
    if (input.validity.badInput) return NaN;
    return numeric ? readNumber(input) ?? skipped : input.value || skipped;
  });
  return { node: grouped(question, wrapper, status.wrapper), read: status.read, focus: () => (wrapper.hidden ? status.input : input).focus() };
}

function moneyPeriod(question, previous) {
  const amount = inputField('Approximate amount in dollars', 'number', previous?.amount, numericRules(question, true));
  amount.input.inputMode = 'decimal';
  const periods = question.options ?? frequencies;
  const period = selectField('Frequency', periods, previous?.frequency ?? (Object.hasOwn(periods, 'monthly') ? 'monthly' : ''));
  const fields = element('div', null, 'assessment-inline-fields');
  fields.append(amount.wrapper, period.wrapper);
  const status = addNonAnswer(fields, previous, () => {
    const number = readNumber(amount.input);
    return number === undefined ? skipped : { amount: number, frequency: period.input.value };
  });
  return { node: grouped(question, fields, status.wrapper), read: status.read, focus: () => (fields.hidden ? status.input : amount.input).focus() };
}

export function questionInput(question, previous) {
  if (question.type === 'choice' && Object.keys(question.options).length <= maxPills) return pills(question, previous);
  if (question.type === 'choice') {
    const { wrapper, input } = selectField(question.label, { ...question.options, ...noAnswer }, previous === skipped ? '' : previous);
    return { node: wrapper, read: () => input.value || skipped, focus: () => input.focus() };
  }
  if (question.type === 'multi') return multichoice(question, previous);
  if (question.type === 'moneyPeriod') return moneyPeriod(question, previous);
  return scalar(question, previous);
}

export function inputError(question) {
  const { min, max } = question.validation ?? {};
  switch (question.type) {
    case 'integer': return min != null && max != null
      ? `Enter a whole number from ${min} to ${max}, or skip the question.`
      : 'Enter a nonnegative whole number, or skip the question.';
    case 'money': return 'Enter a valid amount in dollars, or skip the question.';
    case 'moneyPeriod': return 'Enter a valid dollar amount and choose a frequency, or skip the question.';
    case 'zip': return 'Enter a five-digit ZIP code, or skip the question.';
    case 'date': return 'Enter a valid date, or skip the question.';
    case 'month': return 'Enter a valid month and year, or skip the question.';
    default: return 'Choose an answer, or skip the question.';
  }
}

const dollars = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', minimumFractionDigits: 0 });

export function answerLabel(question, value) {
  if (value == null || value === skipped) return 'Skipped';
  if (value === unknown) return 'Not sure';
  if (question.type === 'multi') return value.map(choice => question.options[choice]).join(', ');
  if (question.type === 'choice') return question.options[value];
  if (question.type === 'money') return dollars.format(value);
  if (question.type === 'moneyPeriod') return `${dollars.format(value.amount)} (${question.options?.[value.frequency] ?? frequencies[value.frequency]})`;
  return String(value);
}
