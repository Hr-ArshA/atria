/**
 * A new tab must show the last look from its very first frame. Stored settings arrive later, so
 * boot.js applies the look saved in localStorage before the page is painted.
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
const errors: string[] = [];

before(async () => {
  profile = await mkdtemp(join(tmpdir(), 'atria-first-paint-'));
  context = await launchWithExtension(profile, resolve('dist/e2e'), {
    viewport: { width: 1200, height: 800 },
    colorScheme: 'light',
  });
  // Runs before any script of the page: records every look the page takes, from the first one.
  await context.addInitScript(() => {
    const looks: string[] = [];
    Object.assign(window, { looks });
    // There is no <html> element yet, so the whole document is watched.
    const record = () => {
      const { scheme, background } = document.documentElement.dataset;
      looks.push(`${scheme}/${background}`);
    };
    new MutationObserver(record).observe(document, {
      subtree: true,
      attributeFilter: ['data-scheme', 'data-background'],
    });
  });
});

after(async () => {
  await context?.close();
  await rm(profile, { recursive: true, force: true });
});

async function openTab(): Promise<Page> {
  const page = await context.newPage();
  page.on('pageerror', (error) => errors.push(String(error)));
  await page.goto('chrome://newtab/');
  await page.waitForSelector('.background');
  return page;
}
const looks = (page: Page) =>
  page.evaluate(() => [...new Set((window as unknown as { looks: string[] }).looks)]);

test('a new tab starts with the last look, without a flash of the default one', async () => {
  const setup = await openTab();
  await setup.evaluate(() =>
    chrome.storage.local.set({
      settings: { theme: 'dark', background: { kind: 'color', color: '#101010' } },
    }),
  );
  // The page saves the look it shows, for the next tab.
  await setup.waitForFunction(() => localStorage.getItem('atria:paint')?.includes('#101010'));
  await setup.close();

  const page = await openTab();
  await page.waitForTimeout(300);
  assert.deepEqual(await looks(page), ['dark/color'], 'the first look is the last one, and stays');
  await page.close();
});

test('a damaged saved look is ignored, and the stored settings take over', async () => {
  const setup = await openTab();
  await setup.evaluate(() => localStorage.setItem('atria:paint', '{"theme":"neon","veil":"x"}'));
  await setup.close();

  const page = await openTab();
  await page.locator('html[data-scheme="dark"][data-background="color"]').waitFor();
  const seen = await looks(page);
  assert.ok(
    seen.every((look) => /^(light|dark)\/(default|color|image)$/.test(look)),
    `only real looks: ${seen.join(', ')}`,
  );
  assert.deepEqual(errors, []);
  await page.close();
});
