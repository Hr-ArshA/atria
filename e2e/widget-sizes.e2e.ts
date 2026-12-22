/**
 * Sizes that a plugin offers: chosen from the widget's menu or its options, applied without a
 * restart, told to the plugin, kept after a reload, and kept inside the window when placed freely.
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

before(async () => {
  profile = await mkdtemp(join(tmpdir(), 'atria-widget-sizes-'));
  context = await launchWithExtension(profile, resolve('dist/e2e'), {
    viewport: { width: 1200, height: 800 },
    colorScheme: 'light',
  });
  page = await context.newPage();
  page.on('pageerror', (error) => errors.push(String(error)));
  await page.goto('chrome://newtab/');
  await page.waitForSelector('.background');
  await page.getByRole('button', { name: 'Add Clock', exact: true }).click();
  await page.locator('.widget.is-visible[data-widget=clock]').waitFor();
});

after(async () => {
  await context?.close();
  await rm(profile, { recursive: true, force: true });
  assert.deepEqual(errors, []);
});

const width = () =>
  page.locator('[data-widget=clock]').evaluate((node) => (node as HTMLElement).offsetWidth);
async function waitForWidth(expected: number) {
  for (const end = Date.now() + 3000; (await width()) !== expected;) {
    assert.ok(Date.now() < end, `the clock is ${await width()} wide, not ${expected}`);
    await page.waitForTimeout(20);
  }
}
/** What the plugin was told, as the clock shows it. */
const toldSize = () =>
  page.frameLocator('iframe[data-plugin=clock]').locator('#root').getAttribute('data-size');
async function waitForToldSize(expected: string) {
  for (const end = Date.now() + 3000; (await toldSize()) !== expected;) {
    assert.ok(Date.now() < end, `the clock was told ${await toldSize()}, not ${expected}`);
    await page.waitForTimeout(20);
  }
}

test('the default size, then another from the menu, without a restart', async () => {
  await waitForWidth(520);
  await waitForToldSize('medium');
  // Kept on the frame element, to see whether it is still the same one afterwards.
  await page.locator('iframe[data-plugin=clock]').evaluate((frame) => {
    (frame as unknown as { before: boolean }).before = true;
  });

  await page.getByRole('button', { name: 'Manage Clock', exact: true }).click();
  const sizes = page.getByRole('group', { name: 'Size' });
  assert.equal(
    await sizes.getByRole('button', { name: 'Medium' }).getAttribute('aria-pressed'),
    'true',
  );
  await sizes.getByRole('button', { name: 'Large' }).click();
  await waitForWidth(640);
  await waitForToldSize('large');
  assert.equal(
    await sizes.getByRole('button', { name: 'Large' }).getAttribute('aria-pressed'),
    'true',
  );
  if (SCREENSHOTS) await page.screenshot({ path: join(SCREENSHOTS, 'widget-sizes.png') });
  await page.keyboard.press('Escape');
  assert.equal(
    await page
      .locator('iframe[data-plugin=clock]')
      .evaluate((frame) => (frame as unknown as { before?: boolean }).before),
    true,
    'the plugin was started again',
  );
});

test("the plugin's options offer the same sizes", async () => {
  await page.getByRole('button', { name: 'Settings', exact: true }).click();
  await page.getByRole('tab', { name: 'Plugins', exact: true }).click();
  await page.getByLabel('Options for Clock').click();
  const select = page.getByRole('combobox', { name: 'Size' });
  assert.equal(await select.inputValue(), 'large');
  await select.selectOption({ label: 'Small' });
  await waitForWidth(320);
  await waitForToldSize('small');
  await page.keyboard.press('Escape');
  await page.locator('dialog.panel').waitFor({ state: 'detached' });
});

test('the size is kept after a reload', async () => {
  await page.reload();
  await page.waitForSelector('.background');
  await page.locator('.widget.is-visible[data-widget=clock]').waitFor();
  await waitForWidth(320);
  await waitForToldSize('small');
});

test('a freely placed widget that grows stays inside the window', async () => {
  // All the way to the right.
  await page.evaluate(async () => {
    const { plugins } = await chrome.storage.local.get('plugins');
    const list = (plugins as { id: string }[]).map((plugin) =>
      plugin.id === 'clock' ? { ...plugin, position: { x: 1, y: 0 } } : plugin,
    );
    await chrome.storage.local.set({ plugins: list });
  });
  await page.locator('[data-slot=free] .widget.is-visible[data-widget=clock]').waitFor();
  await page.getByRole('button', { name: 'Manage Clock', exact: true }).click();
  await page.getByRole('group', { name: 'Size' }).getByRole('button', { name: 'Large' }).click();
  await waitForWidth(640);
  for (const end = Date.now() + 3000; ;) {
    const right = await page
      .locator('[data-widget=clock]')
      .evaluate((node) => node.getBoundingClientRect().right);
    if (right <= 1200 + 0.5) break;
    assert.ok(Date.now() < end, `the clock ends at ${right}`);
    await page.waitForTimeout(20);
  }
});
