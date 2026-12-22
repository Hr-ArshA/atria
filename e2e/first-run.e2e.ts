/**
 * The welcome on a new install: shown on the first tab and in every tab until it is closed, never
 * again afterwards, and gone as soon as there is a plugin.
 */
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { afterEach, beforeEach, test } from 'node:test';
import type { BrowserContext, Page } from 'playwright-core';
import { launchWithExtension } from './chromium.ts';

const { SCREENSHOTS } = process.env;
let context: BrowserContext;
let profile: string;
const errors: string[] = [];
const requests: string[] = [];

// Each test is a new install, so each gets a new profile.
beforeEach(async () => {
  profile = await mkdtemp(join(tmpdir(), 'atria-first-run-'));
  context = await launchWithExtension(profile, resolve('dist/e2e'), {
    viewport: { width: 1200, height: 800 },
    colorScheme: 'light',
  });
  context.on('request', (request) => {
    if (/^https?:/.test(request.url())) requests.push(request.url());
  });
});

afterEach(async () => {
  await context?.close();
  await rm(profile, { recursive: true, force: true });
  assert.deepEqual(errors.splice(0), []);
  assert.deepEqual(requests.splice(0), [], 'nothing may leave the browser');
});

async function openTab(): Promise<Page> {
  const page = await context.newPage();
  page.on('pageerror', (error) => errors.push(String(error)));
  await page.goto('chrome://newtab/');
  await page.waitForSelector('.background');
  return page;
}
const welcomeOf = (page: Page) => page.getByRole('region', { name: 'Welcome to Atria' });
const storedWelcome = (page: Page) =>
  page.evaluate(
    async () =>
      ((await chrome.storage.local.get('settings')).settings as { welcome?: boolean } | undefined)
        ?.welcome,
  );
async function waitForStoredWelcome(page: Page, value: boolean) {
  for (const end = Date.now() + 5000; (await storedWelcome(page)) !== value;) {
    assert.ok(Date.now() < end, 'the welcome setting did not change in time');
    await page.waitForTimeout(20);
  }
}

test('a new install is welcomed until the welcome is closed', async () => {
  const first = await openTab();
  const welcome = welcomeOf(first);
  await welcome.waitFor();
  await welcome.getByText('Hide footer on new tab page', { exact: false }).waitFor();
  if (SCREENSHOTS) await first.screenshot({ path: join(SCREENSHOTS, 'welcome.png') });

  // Typing still goes to the search bar.
  await first.keyboard.type('atria');
  assert.equal(await first.locator('.search-input').inputValue(), 'atria');
  await first.locator('.search-input').fill('');

  // Another tab opened meanwhile shows it too, and closing it in one closes it in both.
  const second = await openTab();
  await welcomeOf(second).waitFor();
  await welcome.getByRole('button', { name: 'Close the welcome' }).click();
  await welcome.waitFor({ state: 'detached' });
  await welcomeOf(second).waitFor({ state: 'detached' });

  const later = await openTab();
  await later.waitForTimeout(500);
  assert.equal(await welcomeOf(later).count(), 0);
});

test('Escape closes it, and it does not come back after a reload', async () => {
  const page = await openTab();
  await welcomeOf(page).waitFor();
  await page.keyboard.press('Escape');
  await welcomeOf(page).waitFor({ state: 'detached' });
  await waitForStoredWelcome(page, false);
  await page.reload();
  await page.waitForSelector('.background');
  await page.waitForTimeout(500);
  assert.equal(await welcomeOf(page).count(), 0);
});

test('one click adds the clock, and only the clock, which ends the welcome', async () => {
  const page = await openTab();
  const welcome = welcomeOf(page);
  await welcome.getByRole('button', { name: 'Add Clock', exact: true }).click();
  await welcome.waitFor({ state: 'detached' });
  await page.locator('iframe[data-plugin="clock"]').waitFor();
  assert.equal(await page.locator('iframe[data-plugin]').count(), 1);
  await waitForStoredWelcome(page, false);
});

test('Choose plugins opens the plugins in Settings', async () => {
  const page = await openTab();
  await welcomeOf(page).getByRole('button', { name: 'Choose plugins' }).click();
  await page.getByRole('tab', { name: 'Plugins', selected: true }).waitFor();
  await welcomeOf(page).waitFor({ state: 'detached' });
});

test('in Persian the welcome is translated and right to left', async () => {
  const page = await openTab();
  await welcomeOf(page).waitFor();
  await page.evaluate(async () => {
    const { settings } = await chrome.storage.local.get('settings');
    await chrome.storage.local.set({ settings: { ...(settings as object), language: 'fa' } });
  });
  const welcome = page.getByRole('region', { name: 'به آتریا خوش آمدید' });
  await welcome.waitFor();
  assert.equal(await welcome.evaluate((node) => getComputedStyle(node).direction), 'rtl');
  await welcome.getByRole('button', { name: 'افزودن ساعت', exact: true }).waitFor();
  if (SCREENSHOTS) await page.screenshot({ path: join(SCREENSHOTS, 'welcome-fa.png') });
});

test('the welcome has no accessibility problems, in either language and theme', async () => {
  const { source } = createRequire(import.meta.url)('axe-core') as { source: string };
  const page = await openTab();
  await welcomeOf(page).waitFor();
  const problems: string[] = [];
  for (const language of ['en', 'fa'] as const) {
    for (const theme of ['light', 'dark'] as const) {
      await page.evaluate(
        async (changes) => {
          const { settings } = await chrome.storage.local.get('settings');
          await chrome.storage.local.set({ settings: { ...(settings as object), ...changes } });
        },
        { language, theme },
      );
      await page.waitForSelector(`html[lang=${language}][data-scheme=${theme}] .welcome`);
      // Colors move for 700ms when the theme changes, and the welcome fades in.
      await page.waitForTimeout(800);
      await page.evaluate(source);
      const violations = await page.evaluate(async () => {
        const axe = (window as unknown as { axe: { run: Function } }).axe;
        const result = await axe.run(document, {
          runOnly: {
            type: 'tag',
            values: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'],
          },
          resultTypes: ['violations'],
        });
        return (result.violations as { id: string; nodes: { target: string[] }[] }[]).flatMap(
          ({ id, nodes }) => nodes.map(({ target }) => `${id} at ${target.join(' ')}`),
        );
      });
      problems.push(...violations.map((line) => `${language} ${theme}: ${line}`));
    }
  }
  assert.deepEqual(problems, []);
});
