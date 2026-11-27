// Run after building and serving dist. Requires Playwright and a local Chromium.
const assert = require('node:assert/strict');
const { chromium } = require('playwright');

async function smoke() {
  const origin = process.env.ASSESSMENT_TEST_ORIGIN || 'http://127.0.0.1:8765';
  const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_BIN || '/usr/bin/chromium' });
  try {
    const context = await browser.newContext({ viewport: { width: 375, height: 760 } });
    const page = await context.newPage();
    await page.clock.setFixedTime(new Date('2026-11-27T12:00:00Z'));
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
    assert.equal(await wizard.getByRole('article').count(), 5);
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
    await press('Detailed assessment');
    await press('Skip');
    await page.getByLabel('Where do you live now?').selectOption('ma');
    await press('Continue');
    await press('Skip');
    await press('See results');
    assert.ok(await wizard.getByRole('link', { name: 'Find local services through 211' }).isVisible());
    await page.getByRole('button', { name: 'Reset answers' }).click();
    assert.ok(await wizard.getByRole('button', { name: 'Detailed assessment' }).isVisible());
    await press('Detailed assessment');
    await press('Skip');
    await page.getByLabel('Where do you live now?').selectOption('ct');
    await press('Continue');
    while (!await wizard.getByRole('heading', { name: 'Who lives with you?' }).isVisible()) await press('Skip');
    await press('Continue');
    while (!await wizard.getByLabel('Income information').isVisible()) await press('Skip');
    await wizard.getByLabel('Income information').selectOption('report');
    await press('Continue');
    assert.match(await wizard.getByRole('alert').textContent(), /Enter a source/);
    await wizard.getByRole('combobox', { name: 'Source', exact: true }).selectOption('wages');
    await wizard.getByLabel('Frequency').selectOption('biweekly');
    await wizard.getByLabel('Amount in dollars per payment').fill('120');
    await press('Continue');
    assert.ok(await wizard.getByText(/Wages \$ 120/).isVisible());
    assert.deepEqual(errors, []);
  } finally {
    await browser.close();
  }
}

smoke().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
