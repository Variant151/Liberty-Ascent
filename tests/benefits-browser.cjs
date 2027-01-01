// Run after building and serving dist. Requires Playwright and a local Chromium.
const assert = require('node:assert/strict');
const { chromium } = require('playwright');
const schema = require('../specs/questionnaire.json');

const origin = process.env.ASSESSMENT_TEST_ORIGIN || 'http://127.0.0.1:8765';
const savedKey = 'liberty_ascent_screener_saved_v1';

async function open(browser, size) {
  const context = await browser.newContext({ viewport: size });
  const page = await context.newPage();
  page.setDefaultTimeout(5000);
  const errors = [];
  page.on('pageerror', error => errors.push(error));
  const wizard = page.getByRole('region', { name: 'Benefits assessment' });
  return {
    context, page, wizard, errors,
    press: name => wizard.getByRole('button', { name, exact: true }).click(),
    heading: name => wizard.getByRole('heading', { name, exact: true }),
    pick: (question, answer) => wizard.getByRole('group', { name: question }).getByRole('radio', { name: answer, exact: true }).check(),
    async town(name) {
      await page.getByRole('combobox', { name: 'Town or city' }).fill(name);
      await page.getByRole('option', { name, exact: true }).click();
      await wizard.getByRole('button', { name: 'Continue', exact: true }).click();
    },
  };
}

async function roommatePath(browser) {
  const t = await open(browser, { width: 375, height: 760 });
  const { page, wizard, press, heading, pick } = t;
  await page.goto(`${origin}/benefits.html`);
  await press('Start Quick');
  await press('No immediate need');
  await t.town('Hartford');
  await press('Continue');
  await pick('How old are you?', '18–64');
  await press('+ Adult');
  const person = wizard.getByRole('listitem').filter({ has: page.getByRole('heading', { name: 'Person 2' }) });
  const answer = (question, option) => person.getByRole('group', { name: question }).getByRole('radio', { name: option, exact: true }).check();
  const income = person.getByRole('group', { name: /this person make before taxes/ });
  assert.equal(await person.getByRole('group', { name: /buy and prepare food/ }).count(), 0);
  await answer(/related to you/, 'Unrelated');
  assert.equal(await income.count(), 0);
  await answer(/buy and prepare food/, 'No');
  await answer(/file taxes together/, 'No');
  await income.getByRole('spinbutton').fill('2500');
  await press('Continue');
  await wizard.getByRole('group', { name: /exact household income/ }).getByRole('spinbutton').fill('4000');
  await press('Continue');
  await heading('Your results').waitFor();
  await heading('SNAP').waitFor();
  assert.ok(await wizard.getByRole('button', { name: /^Log my work hours/ }).isVisible());
  assert.ok(await wizard.getByText('SNAP leaves out 1 adult who buys food separately.').isVisible());

  // The calculator keeps the split until the household changes.
  await press('See what a raise would change');
  await page.waitForURL(/calculator/);
  const note = page.locator('#handoff-apart');
  assert.ok(await note.isVisible());
  await page.getByLabel('Adults (18+)').selectOption('3');
  assert.ok(await note.isHidden());
  assert.deepEqual(t.errors, []);
  await t.context.close();
}

async function quickPath(browser) {
  const t = await open(browser, { width: 375, height: 760 });
  const { page, wizard, press, heading, pick } = t;
  await page.goto(origin);
  await page.getByRole('link', { name: 'Buying food' }).click();
  await heading('Do you need help right away?').waitFor();
  assert.equal(new URL(page.url()).hash, '');
  assert.equal(await page.locator(':focus').textContent(), 'Do you need help right away?');
  await press('No safe place to stay or facing eviction');
  assert.ok(await page.getByRole('link', { name: 'Call 2-1-1 for housing help' }).isVisible());
  await press('No immediate need');

  // The town list works by keyboard, and an unknown town is explained.
  const town = page.getByRole('combobox', { name: 'Town or city' });
  await town.fill('Atlantis');
  await press('Continue');
  assert.ok(await wizard.getByText('Choose a Connecticut town from the list').isVisible());
  await town.fill('hartf');
  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('Enter');
  assert.equal(await town.inputValue(), 'Hartford');
  await press('Continue');

  assert.equal(await wizard.getByRole('button', { name: /^Buying food/ }).getAttribute('aria-pressed'), 'true');
  await press('Continue');
  await press('Continue');
  assert.ok(await wizard.getByText('Your age group makes the estimate more accurate').isVisible());
  await pick('How old are you?', '18–64');
  await press('+ Child under 5');
  await press('Continue');
  await pick(/total annual income/, '$15,000 – $25,000 / year');
  await page.getByRole('complementary', { name: 'Your results so far' }).getByText(/^About \$/).waitFor();

  // The browser's Back button moves one step and keeps the answers.
  await page.goBack();
  await heading('Who lives with you?').waitFor();
  assert.ok(await heading('Person 2').isVisible());
  await page.goForward();
  await heading('What does your household live on?').waitFor();
  await press('Continue');

  await heading('Your results').waitFor();
  for (const name of ['SNAP', 'WIC', 'HUSKY Health']) assert.ok(await heading(name).isVisible(), name);
  const [download] = await Promise.all([page.waitForEvent('download'), press('Download PDF results')]);
  assert.match(download.suggestedFilename(), /\.pdf$/);
  assert.deepEqual(await page.evaluate(() => [localStorage.length, sessionStorage.length, location.search, location.hash]), [0, 0, '', '']);
  assert.equal((await t.context.cookies()).length, 0);
  for (const width of [320, 375, 768, 1280]) {
    await page.setViewportSize({ width, height: 800 });
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `No overflow at ${width}px`);
  }
  await page.emulateMedia({ media: 'print' });
  assert.ok(await heading('Your results').isVisible());
  assert.ok(!await wizard.getByRole('button', { name: 'Print results' }).isVisible());

  // The letters page opens with the answers filled in, and nothing outlives the tab.
  await page.emulateMedia({ media: 'screen' });
  assert.equal(await wizard.getByRole('button', { name: /^Log my work hours/ }).count(), 0);
  await wizard.getByRole('button', { name: /^Send papers to DSS/ }).click();
  await page.waitForURL(/toolkit\.html.*#tool=dss-cover-sheet/);
  await page.waitForFunction(() => sessionStorage.getItem('liberty_ascent_toolkit_v1'));
  const { facts } = JSON.parse(await page.evaluate(() => sessionStorage.getItem('liberty_ascent_toolkit_v1')));
  assert.equal(facts.town, 'Hartford');
  assert.equal(await page.evaluate(() => localStorage.length), 0);

  // Each new week in the hours log keeps the employer, so only the hours are left to type.
  await page.goto(`${origin}/toolkit.html#tool=hours-log`);
  const hoursRow = name => page.getByRole('textbox', { name, exact: true });
  await hoursRow('Employer or organization').fill('Library');
  await page.getByRole('button', { name: 'Add hours' }).click();
  assert.equal(await hoursRow('Employer or organization').nth(1).inputValue(), 'Library');
  assert.equal(await hoursRow('Day or week').nth(1).inputValue(), 'Week 2');
  assert.ok(await hoursRow('Hours').nth(1).evaluate(input => input === document.activeElement));
  assert.deepEqual(t.errors, []);
}

async function detailedPath(browser) {
  const t = await open(browser, { width: 1280, height: 800 });
  const { page, wizard, press, heading, pick, town } = t;
  const until = async name => {
    for (let index = 0; index < 60 && !await heading(name).isVisible(); index++) await press('Continue');
    assert.ok(await heading(name).isVisible(), name);
  };
  await page.goto(`${origin}/benefits.html`);
  await page.getByLabel('Save my place').waitFor({ state: 'hidden' });
  await press('Start Deep');
  await press('Continue');
  await town('New Haven');
  await press('Continue');
  await pick('How old are you?', '18–64');
  await press('Continue');
  await press('Continue');
  await heading('What should we look at more closely?').waitFor();
  await press('Clear topics');
  for (const id of ['income', 'benefits', 'housing']) {
    await wizard.getByRole('checkbox', { name: schema.topics.find(topic => topic.id === id).label, exact: true }).check();
  }
  await press('Continue');
  await until('Income sources');
  await press('Add income source');
  await wizard.getByLabel('Approximate amount in dollars').fill('1.001');
  await wizard.getByRole('combobox', { name: 'Frequency', exact: true }).selectOption('biweekly');
  await press('Continue');
  assert.ok(await wizard.getByText('Enter a valid dollar amount and choose a frequency, or skip the question.').isVisible());
  await wizard.getByLabel('Approximate amount in dollars').fill('800');

  // Nothing is stored until someone asks, and then a reload offers it back.
  assert.equal(await page.evaluate(() => localStorage.length), 0);
  await page.getByLabel('Save my place').check();
  assert.equal(await page.evaluate(() => localStorage.length), 1);
  await page.reload();
  await press('Continue');
  await heading('Income sources').waitFor();
  assert.equal(await wizard.getByLabel('Approximate amount in dollars').inputValue(), '800');
  await until('Review your answers');
  await press('See results');
  await heading('Your results').waitFor();
  await page.getByRole('button', { name: 'Start over' }).click();
  await wizard.getByRole('button', { name: 'Start Quick' }).waitFor();
  assert.equal(await page.evaluate(key => localStorage.getItem(key), savedKey), null);
  await page.reload();
  assert.equal(await wizard.getByText('Pick up where you left off').count(), 0);
  assert.deepEqual(t.errors, []);
}

/** Opens are counted only with the box checked, and once for each tool. */
async function toolCounts(browser) {
  const t = await open(browser, { width: 1280, height: 800 });
  const { page } = t;
  const sent = [];
  await page.route('**/api/tool-opens', route => { sent.push(route.request().postDataJSON()); return route.fulfill({ status: 201, body: '{}' }); });
  const log = { tool: 'hours-log', source: 'site' };
  const card = page.getByRole('link', { name: /^Log my work hours/ });
  const box = page.getByRole('checkbox', { name: /count the tools you open/ });
  await page.goto(origin);
  await card.click();
  await box.waitFor();
  assert.deepEqual(sent, []);
  await box.check();
  await page.waitForTimeout(100);
  assert.deepEqual(sent, [log]);

  await page.goto(origin);
  await page.getByText('Privacy and optional analytics').click();
  await page.locator('#use-case-consent').check();
  await card.click();
  await box.check();
  await page.goto(`${page.url().split('#')[0]}#tool=bill-check`);
  await page.waitForTimeout(100);
  assert.deepEqual(sent, [log, log, { tool: 'bill-check', source: 'site' }]);
  assert.deepEqual(t.errors, []);
}

(async () => {
  const browser = await chromium.launch(process.env.CHROMIUM_BIN ? { executablePath: process.env.CHROMIUM_BIN } : {});
  try {
    await Promise.all([quickPath(browser), detailedPath(browser), roommatePath(browser), toolCounts(browser)]);
    console.log('Browser checks passed.');
  } finally {
    await browser.close();
  }
})().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
