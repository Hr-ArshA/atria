/**
 * The accent color: chosen in Appearance, applied to the page and passed on to plugins at once,
 * and kept after a reload.
 */
import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { after, before, test } from 'node:test';
import type { BrowserContext, Page } from 'playwright-core';
import { launchWithExtension } from './chromium.ts';

const { SCREENSHOTS } = process.env;
const shoot = async (page: Page, name: string) => {
  if (SCREENSHOTS) await page.screenshot({ path: join(SCREENSHOTS, `${name}.png`) });
};
let context: BrowserContext;
let profile: string;
let page: Page;
const errors: string[] = [];

before(async () => {
  profile = await mkdtemp(join(tmpdir(), 'atria-accent-'));
  context = await launchWithExtension(profile, resolve('dist/e2e'), {
    viewport: { width: 1200, height: 800 },
    colorScheme: 'light',
  });
  page = await context.newPage();
  page.on('pageerror', (error) => errors.push(String(error)));
  await page.goto('chrome://newtab/');
  await page.getByRole('button', { name: 'Add Clock', exact: true }).click();
  await page.locator('.widget.is-visible[data-widget=clock]').waitFor();
});

after(async () => {
  await context?.close();
  await rm(profile, { recursive: true, force: true });
  assert.deepEqual(errors, []);
});

const pageAccent = () =>
  page.evaluate(() =>
    getComputedStyle(document.documentElement).getPropertyValue('--accent').trim(),
  );
const pluginAccent = () =>
  page
    .frameLocator('iframe[data-plugin=clock]')
    .locator(':root')
    .evaluate((root) => getComputedStyle(root).getPropertyValue('--atria-accent').trim());

async function waitFor(read: () => Promise<string>, expected: string, what: string) {
  const end = Date.now() + 5000;
  let value = await read();
  while (value !== expected && Date.now() < end) {
    await page.waitForTimeout(50);
    value = await read();
  }
  assert.equal(value, expected, what);
}

test('indigo by default, then another accent for the page and the plugins at once', async () => {
  assert.equal(await pageAccent(), '#3c4fa8');
  await waitFor(pluginAccent, '#3c4fa8', 'the plugin starts with indigo');

  await page.getByRole('button', { name: 'Settings', exact: true }).click();
  const accents = page.getByRole('group', { name: 'Accent color' });
  const names = await accents
    .getByRole('button')
    .evaluateAll((buttons) => buttons.map((button) => button.getAttribute('aria-label')));
  assert.deepEqual(names, ['Indigo', 'Teal', 'Green', 'Amber', 'Violet']);
  assert.equal(
    await accents.getByRole('button', { name: 'Indigo' }).getAttribute('aria-pressed'),
    'true',
  );

  await accents.getByRole('button', { name: 'Teal' }).click();
  await waitFor(pageAccent, '#00666a', 'the page takes teal');
  await waitFor(pluginAccent, '#00666a', 'the plugin takes teal without a reload');
  assert.equal(
    await accents.getByRole('button', { name: 'Teal' }).getAttribute('aria-pressed'),
    'true',
  );
  await shoot(page, 'accent-teal');
});

test('each accent has its own color in the dark theme', async () => {
  await page.getByRole('radio', { name: 'Dark', exact: true }).check();
  await waitFor(pageAccent, '#6ad3d9', 'the dark teal');
  await waitFor(pluginAccent, '#a8e3e6', 'the plugin gets teal for a dark ground');
  await shoot(page, 'accent-teal-dark');
  await page.getByRole('radio', { name: 'Light', exact: true }).check();
  await waitFor(pageAccent, '#00666a', 'back to the light teal');
  // Saved, so that the reload below finds the light theme.
  await waitFor(
    () =>
      page.evaluate(async () => {
        const { settings } = await chrome.storage.local.get('settings');
        return (settings as { theme: string }).theme;
      }),
    'light',
    'the light theme is stored',
  );
});

test('the accent is kept after a reload', async () => {
  await page.reload();
  await page.locator('.widget.is-visible[data-widget=clock]').waitFor();
  assert.equal(await pageAccent(), '#00666a');
  await waitFor(pluginAccent, '#00666a', 'the plugin after a reload');
});
