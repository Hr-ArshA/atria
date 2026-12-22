/**
 * Per-widget background opacity: starts at the active theme's real surface opacity, updates the
 * plugin's `--atria-surface` at once, survives a reload, and resets back to the theme default.
 */
import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { after, before, test } from 'node:test';
import type { BrowserContext, Page } from 'playwright-core';
import { launchWithExtension } from './chromium.ts';

let context: BrowserContext;
let profile: string;
let page: Page;
const errors: string[] = [];

before(async () => {
  profile = await mkdtemp(join(tmpdir(), 'atria-opacity-'));
  context = await launchWithExtension(profile, resolve('dist/e2e'), {
    viewport: { width: 1200, height: 800 },
    colorScheme: 'light',
  });
  page = await context.newPage();
  page.on('pageerror', (error) => errors.push(String(error)));
  await page.goto('chrome://newtab/');
  await page.getByRole('button', { name: 'Settings', exact: true }).click();
  await page.getByRole('tab', { name: 'Plugins', exact: true }).click();
  await page.getByRole('button', { name: 'Add Quick Notes', exact: true }).click();
  await page.getByRole('button', { name: 'Add plugin', exact: true }).click();
  await page.locator('.widget.is-visible[data-widget=quick-notes]').waitFor();
});

after(async () => {
  await context?.close();
  await rm(profile, { recursive: true, force: true });
  assert.deepEqual(errors, []);
});

const pluginSurface = () =>
  page
    .frameLocator('iframe[data-plugin=quick-notes]')
    .locator(':root')
    .evaluate((root) => getComputedStyle(root).getPropertyValue('--atria-surface').trim());

async function waitFor(read: () => Promise<string>, match: RegExp | string, what: string) {
  const end = Date.now() + 5000;
  let value = await read();
  const ok = (current: string) =>
    typeof match === 'string' ? current === match : match.test(current);
  while (!ok(value) && Date.now() < end) {
    await page.waitForTimeout(50);
    value = await read();
  }
  assert.ok(ok(value), `${what}: got "${value}"`);
}

test('the slider reflects the real default opacity in light and dark themes', async () => {
  await page.locator('.plugin summary').click();
  const slider = page.getByRole('slider', { name: /Background opacity/ });
  assert.equal(await slider.inputValue(), '55');
  assert.equal(
    await page.getByRole('button', { name: 'Reset to theme default', exact: true }).count(),
    0,
  );

  // Switch to dark theme and verify the slider follows the dark ground's 45% default.
  await page.getByRole('tab', { name: 'Appearance', exact: true }).click();
  await page.getByRole('radio', { name: 'Dark', exact: true }).check();
  await page.locator('html[data-ground="dark"]').waitFor();
  await page.getByRole('tab', { name: 'Plugins', exact: true }).click();
  await page.locator('.plugin summary').click();
  await waitFor(() => slider.inputValue(), '45', 'dark ground default opacity');

  // Switch back to light theme.
  await page.getByRole('tab', { name: 'Appearance', exact: true }).click();
  await page.getByRole('radio', { name: 'Light', exact: true }).check();
  await page.locator('html[data-ground="light"]').waitFor();
  await page.getByRole('tab', { name: 'Plugins', exact: true }).click();
  await page.locator('.plugin summary').click();
  await waitFor(() => slider.inputValue(), '55', 'light ground default opacity');
});

test('moving the slider updates the plugin at once, survives reload, and can be reset', async () => {
  const slider = page.getByRole('slider', { name: /Background opacity/ });
  await slider.fill('20');
  await waitFor(pluginSurface, /0?\.2\)$/, 'plugin receives 20% surface opacity');

  const reset = page.getByRole('button', { name: 'Reset to theme default', exact: true });
  await reset.waitFor();

  await page.reload();
  await page.locator('.widget.is-visible[data-widget=quick-notes]').waitFor();
  await waitFor(pluginSurface, /0?\.2\)$/, 'plugin keeps 20% opacity after reload');

  await page.getByRole('button', { name: 'Settings', exact: true }).click();
  await page.getByRole('tab', { name: 'Plugins', exact: true }).click();
  await page.locator('.plugin summary').click();
  assert.equal(await page.getByRole('slider', { name: /Background opacity/ }).inputValue(), '20');

  await page.getByRole('button', { name: 'Reset to theme default', exact: true }).click();
  await waitFor(
    pluginSurface,
    /0?\.55\)$/,
    'plugin returns to light theme default surface opacity',
  );
  await waitFor(
    () => page.getByRole('slider', { name: /Background opacity/ }).inputValue(),
    '55',
    'slider returns to 55 after reset',
  );
  assert.equal(
    await page.getByRole('button', { name: 'Reset to theme default', exact: true }).count(),
    0,
  );
});
