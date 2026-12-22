/**
 * Closing the settings puts the focus in the search bar, so the next keys do not go to the Settings
 * button, but never takes it from where the user already put it, such as a widget.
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
const note = () => page.frameLocator('iframe[data-plugin=quick-notes]').getByRole('textbox');

before(async () => {
  profile = await mkdtemp(join(tmpdir(), 'atria-settings-focus-'));
  context = await launchWithExtension(profile, resolve('dist/e2e'), {
    viewport: { width: 1000, height: 800 },
    colorScheme: 'light',
  });
  page = await context.newPage();
  await page.goto('chrome://newtab/');
  await page.waitForSelector('.background');
  await page.getByRole('button', { name: 'Settings', exact: true }).click();
  await page.getByRole('tab', { name: 'Plugins', exact: true }).click();
  await page.getByRole('button', { name: 'Add Quick Notes' }).click();
  await page.getByRole('button', { name: 'Add plugin' }).click();
  await page.getByRole('switch', { name: 'Turn on Quick Notes' }).waitFor();
  await note().waitFor();
});

after(async () => {
  await context?.close();
  await rm(profile, { recursive: true, force: true });
});

test('closed with Escape, the focus goes to the search bar', async () => {
  await page.keyboard.press('Escape');
  await page.locator('dialog.panel').waitFor({ state: 'detached' });
  assert.ok(
    await page.locator('.search input').evaluate((input) => input === document.activeElement),
  );
});

test('a widget clicked as the settings close keeps the focus', async () => {
  await page.getByRole('button', { name: 'Settings', exact: true }).click();
  await page.locator('dialog.panel').waitFor();
  // Both in one moment, as a quick click right after Escape: before the page reacts to the close.
  await page.evaluate(() => {
    document.querySelector<HTMLDialogElement>('dialog.panel')!.close();
    document.querySelector<HTMLIFrameElement>('iframe[data-plugin=quick-notes]')!.focus();
  });
  await page.locator('dialog.panel').waitFor({ state: 'detached' });
  await page.waitForTimeout(100);
  const focused = await page.evaluate(() => (document.activeElement as HTMLElement).dataset.plugin);
  assert.equal(focused, 'quick-notes');
  await page.keyboard.type('hello');
  assert.equal(await page.locator('.search input').inputValue(), '');
});
