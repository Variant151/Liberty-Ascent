// Run after building and serving dist. Requires Playwright and a local Chromium.
const assert = require('node:assert/strict');
const { chromium } = require('playwright');
const { readFile } = require('node:fs/promises');
const schema = require('../specs/questionnaire.json');

async function smoke() {
  const origin = process.env.ASSESSMENT_TEST_ORIGIN || 'http://127.0.0.1:8765';
  const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_BIN || '/usr/bin/chromium' });
  try {
    const context = await browser.newContext({ viewport: { width: 375, height: 760 } });
    const page = await context.newPage();
    page.setDefaultTimeout(5000);
    await page.clock.setFixedTime(new Date('2026-12-03T12:00:00Z'));
    const requests = [];
    const errors = [];
    page.on('request', request => requests.push(request));
    page.on('pageerror', error => errors.push(error));
    await page.goto(origin, { waitUntil: 'domcontentloaded' });
    const verifyPath = async (name, fragment) => {
      await page.getByRole('link', { name }).first().click();
      assert.equal(new URL(page.url()).hash, fragment);
      await page.goto(origin, { waitUntil: 'domcontentloaded' });
    };
    await verifyPath(/^Check a notice/, '#understand');
    await verifyPath(/^Find benefits/, '#benefit-intake');
    await verifyPath(/^Get housing help/, '#housing-route');
    requests.length = 0;
    await page.getByRole('link', { name: /^Discover benefits/ }).click();
    const wizard = page.getByRole('region', { name: 'Benefits assessment' });
    const press = name => wizard.getByRole('button', { name, exact: true }).click();
    await wizard.getByRole('button', { name: 'Quick assessment' }).focus();
    await page.keyboard.press('Enter');
    assert.equal(await page.locator(':focus').textContent(), 'About your household');
    await page.getByLabel('Do you need help right away?').selectOption('housing');
    assert.ok(await page.getByRole('link', { name: 'Call 2-1-1 for housing help' }).isVisible());
    await press('Continue');
    await page.getByLabel('Where do you live now?').selectOption('ct');
    await press('Continue');
    await page.getByLabel('Would help buying food be useful?').selectOption('yes');
    await press('Continue');
    for (let index = 0; index < 4; index++) await press('Skip');
    await press('Add person');
    await press('Continue');
    await page.getByLabel('Which age group describes this person?').selectOption('adult');
    await press('Continue');
    await press('Skip');
    await page.getByLabel('Which age group describes this person?').selectOption('under5');
    await press('Continue');
    await page.getByLabel('How is this person related to you?').selectOption('child');
    await press('Continue');
    await wizard.getByRole('button', { name: 'Edit You. Which age group describes this person?' }).click();
    await press('Continue');
    await press('See results');
    assert.ok(await wizard.getByRole('heading', { name: 'Benefits to explore' }).isVisible());
    for (const name of ['SNAP', 'WIC']) {
      assert.ok(await wizard.getByRole('heading', { name, exact: true }).isVisible());
    }
    await wizard.getByText('Other Connecticut programs', { exact: true }).click();
    for (const name of ['HUSKY Health', 'Connecticut Energy Assistance Program', 'Care 4 Kids']) {
      assert.ok(await wizard.getByRole('heading', { name, exact: true }).isVisible());
    }
    assert.ok(await wizard.getByText('Person 2 meets the WIC child age criterion (under 5).').isVisible());
    const [download] = await Promise.all([page.waitForEvent('download'), press('Download results')]);
    assert.equal(download.suggestedFilename(), 'liberty-ascent-benefits.txt');
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    assert.deepEqual(await page.evaluate(async () => [
      localStorage.length, sessionStorage.length, (await indexedDB.databases()).length, location.search, location.hash,
    ]), [0, 0, 0, '', '']);
    assert.equal((await context.cookies()).length, 0);
    assert.ok(requests.every(request => request.method() === 'GET' &&
      new URL(request.url()).origin === origin && !new URL(request.url()).search &&
      ['document', 'stylesheet', 'script'].includes(request.resourceType())));
    await page.getByRole('link', { name: 'Clear answers and exit' }).click();
    await page.goBack();
    assert.ok(await wizard.getByRole('button', { name: 'Quick assessment' }).isVisible());
    await press('Full assessment');
    await press('Skip');
    await page.getByLabel('Where do you live now?').selectOption('ma');
    await press('Continue');
    await page.getByLabel('Do you have a benefits notice you want help understanding?').selectOption('yes');
    await press('Continue');
    await press('See results');
    assert.ok(await wizard.getByRole('link', { name: 'Find local services through 211' }).isVisible());
    assert.ok(await wizard.getByRole('link', { name: 'Open the notice and appeal tools' }).isVisible());
    assert.equal(await wizard.getByRole('link', { name: 'Prepare a hearing letter for a DSS notice' }).count(), 0);
    await page.getByRole('button', { name: 'Reset answers' }).click();
    assert.ok(await wizard.getByRole('button', { name: 'Full assessment' }).isVisible());

    const heading = name => wizard.getByRole('heading', { name, exact: true });
    async function skipTo(name, max = 100) {
      for (let index = 0; index < max && !await heading(name).isVisible(); index++) await press('Skip');
      assert.ok(await heading(name).isVisible(), name);
    }
    requests.length = 0;
    await press('Deep assessment');
    await press('Skip');
    await page.getByLabel('Where do you live now?').selectOption('ct');
    await press('Continue');
    await skipTo('Which topics would you like to explore?', 6);
    for (const id of ['income', 'benefits']) {
      const topic = schema.topics.find(item => item.id === id);
      await wizard.getByRole('checkbox', { name: topic.label, exact: true }).check();
    }
    await press('Continue');
    await press('Continue'); // Anonymous household member list
    await skipTo('Income sources');

    const fields = scope => schema.repeatables.find(record => record.scope === scope).fields;
    const label = (scope, id) => fields(scope).find(question => question.id === id).label;
    const source = fields('incomeSource').find(question => question.id === 'IS001');
    await press('Add income source');
    await page.getByLabel('Whose income is this?').selectOption('0');
    await wizard.getByRole('combobox', { name: source.label, exact: true }).selectOption(Object.keys(source.options)[0]);
    await page.getByLabel('Approximate amount in dollars').fill('1.001');
    await wizard.getByRole('combobox', { name: 'Frequency', exact: true }).selectOption('biweekly');
    await press('Continue');
    const alert = wizard.getByText('Enter a valid dollar amount and choose a frequency, or skip the question.');
    assert.ok(await alert.isVisible());
    assert.equal(await page.locator(':focus').getAttribute('aria-invalid'), 'true');
    await page.getByLabel('Approximate amount in dollars').fill('120');
    await press('Continue');

    await skipTo('Existing benefits');
    await press('Add benefit');
    await page.getByLabel('Who is this benefit for?').selectOption('0');
    await wizard.getByRole('combobox', { name: label('benefit', 'B001'), exact: true }).selectOption('snap');
    await wizard.getByRole('combobox', { name: label('benefit', 'B002'), exact: true }).selectOption('receiving');
    await press('Continue');
    await skipTo('Review your answers');
    await wizard.getByText(/^Income .* answered/).click();
    assert.ok(await wizard.getByText('$120 (Every two weeks)', { exact: true }).isVisible());
    await press('See results');
    assert.ok(await wizard.getByText('Reported benefit status for Person 1: Currently receiving.').isVisible());
    const [deepDownload] = await Promise.all([page.waitForEvent('download'), press('Download results')]);
    const report = await readFile(await deepDownload.path(), 'utf8');
    assert.match(report, /Reported benefit status for Person 1: Currently receiving/);
    assert.doesNotMatch(report, /\$120|\[object Object\]/);
    assert.deepEqual(requests, []);
    await page.emulateMedia({ media: 'print' });
    assert.ok(await heading('Benefits to explore').isVisible());
    assert.ok(!await wizard.getByRole('button', { name: 'Download results' }).isVisible());
    await page.emulateMedia({ media: 'screen' });
    for (const width of [320, 375, 768, 1280]) {
      await page.setViewportSize({ width, height: 800 });
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `No overflow at ${width}px`);
    }
    await page.getByRole('button', { name: 'Reset answers' }).click();
    assert.ok(await wizard.getByRole('button', { name: 'Deep assessment' }).isVisible());
    assert.equal(await wizard.getByText('Currently receiving', { exact: true }).count(), 0);
    assert.deepEqual(errors, []);
  } finally {
    await browser.close();
  }
}

smoke().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
