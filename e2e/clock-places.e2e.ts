/**
 * The Clock with other places: none at first, chosen in its options, each with its own time and,
 * when it differs, the day there; kept after a reload, and in Persian too.
 */
import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { after, before, test } from 'node:test';
import type { BrowserContext, Page } from 'playwright-core';
import { launchWithExtension } from './chromium.ts';

const { SCREENSHOTS } = process.env;
let context: BrowserContext;
let profile: string;
let page: Page;
const errors: string[] = [];
const clock = () => page.frameLocator('iframe[data-plugin=clock]');
const places = () => clock().locator('.places li');

before(async () => {
  profile = await mkdtemp(join(tmpdir(), 'atria-clock-places-'));
  context = await launchWithExtension(profile, resolve('dist/e2e'), {
    viewport: { width: 1200, height: 800 },
    colorScheme: 'light',
    timezoneId: 'Asia/Tehran',
  });
  page = await context.newPage();
  page.on('pageerror', (error) => errors.push(String(error)));
  await page.goto('chrome://newtab/');
  await page.waitForSelector('.background');
  await page.evaluate(() =>
    chrome.storage.local.set({ 'plugin-config:clock': { hours: 'h23', showDate: true } }),
  );
  await page.getByRole('button', { name: 'Settings', exact: true }).click();
  await page.getByRole('tab', { name: 'Plugins', exact: true }).click();
  await page.getByRole('button', { name: 'Add Clock' }).click();
  await page.getByRole('button', { name: 'Add plugin' }).click();
  await page.getByRole('switch', { name: 'Turn on Clock' }).waitFor();
});

after(async () => {
  await context?.close();
  await rm(profile, { recursive: true, force: true });
  assert.deepEqual(errors, []);
});

/** The time a place shows, worked out here, to compare with the widget. */
const timeIn = (zone: string) =>
  page.evaluate(
    (timeZone) =>
      new Date().toLocaleTimeString('en', {
        hour: 'numeric',
        minute: '2-digit',
        hourCycle: 'h23',
        timeZone,
      }),
    zone,
  );

test('with no places, the clock is as it was', async () => {
  await clock()
    .locator('.time')
    .getByText(/^\d\d:\d\d$/)
    .waitFor();
  assert.equal(await places().count(), 0);
  assert.equal(await clock().locator('.places').isVisible(), false);
});

test('places chosen in the options show their time, and the day when it differs', async () => {
  await page.getByLabel('Options for Clock').click();
  await page.getByLabel('Another place').selectOption({ label: 'Tokyo' });
  await page.getByLabel('A second place').selectOption({ label: 'Los Angeles' });
  await page.getByLabel('A third place').selectOption({ label: 'Tokyo' });
  await places().nth(1).waitFor();
  assert.equal(await places().count(), 2, 'Tokyo once');
  const shown = await places().allTextContents();
  assert.match(shown[0]!, /^Tokyo/);
  assert.match(shown[1]!, /^Los Angeles/);
  for (const [index, zone] of ['Asia/Tokyo', 'America/Los_Angeles'].entries()) {
    const expected = await timeIn(zone);
    const actual = await places().nth(index).locator('time').textContent();
    // The minute may turn between the two readings.
    if (actual !== expected) assert.equal(actual, await timeIn(zone));
  }
  // The day differs when it is a different date there, as the page sees it in Tehran.
  const days = await page.evaluate(() =>
    ['Asia/Tokyo', 'America/Los_Angeles'].map((timeZone) => {
      const date = (zone?: string) => new Date().toLocaleDateString('en-CA', { timeZone: zone });
      const offset = Math.round((Date.parse(date(timeZone)) - Date.parse(date())) / 86_400_000);
      return offset
        ? ` (${new Intl.RelativeTimeFormat('en', { numeric: 'auto' }).format(offset, 'day')})`
        : '';
    }),
  );
  assert.deepEqual(await places().locator('.place-day').allTextContents(), days);
  await page.keyboard.press('Escape');
  await page.locator('dialog.panel').waitFor({ state: 'detached' });
  if (SCREENSHOTS) await page.screenshot({ path: join(SCREENSHOTS, 'clock-places.png') });
});

test('the places stay after a reload, and read right to left in Persian', async () => {
  await page.reload();
  await places().nth(1).waitFor();
  await page.evaluate(async () => {
    const { settings } = await chrome.storage.local.get('settings');
    await chrome.storage.local.set({ settings: { ...(settings as object), language: 'fa' } });
  });
  await clock().getByText('توکیو').waitFor();
  await clock().getByText('لس‌آنجلس').waitFor();
  assert.equal(await clock().locator('html').getAttribute('dir'), 'rtl');
  await clock()
    .locator('.place-time')
    .first()
    // One digit for an hour before ten, as Persian writes it: ۰:۰۴ just after midnight.
    .getByText(/^[۰-۹]{1,2}:[۰-۹]{2}$/)
    .waitFor();
  if (SCREENSHOTS) {
    await page.waitForTimeout(800);
    await page.screenshot({ path: join(SCREENSHOTS, 'clock-places-fa.png') });
  }
});
