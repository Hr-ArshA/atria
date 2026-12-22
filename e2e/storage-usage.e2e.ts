/**
 * What Atria stores: each plugin's share of its 1 MB in its options, and the parts and the total in
 * the Backup tab, kept up to date and in the user's language.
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
  profile = await mkdtemp(join(tmpdir(), 'atria-storage-usage-'));
  context = await launchWithExtension(profile, resolve('dist/e2e'), {
    viewport: { width: 1200, height: 900 },
    colorScheme: 'light',
  });
  page = await context.newPage();
  page.on('pageerror', (error) => errors.push(String(error)));
  await page.goto('chrome://newtab/');
  await page.waitForSelector('.background');
  await page.getByRole('button', { name: 'Settings', exact: true }).click();
  await page.getByRole('tab', { name: 'Plugins', exact: true }).click();
  await page.getByRole('button', { name: 'Add Quick Notes' }).click();
  await page.getByRole('button', { name: 'Add plugin' }).click();
  await page.getByRole('switch', { name: 'Turn on Quick Notes' }).waitFor();
});

after(async () => {
  await context?.close();
  await rm(profile, { recursive: true, force: true });
  assert.deepEqual(errors, []);
});

/** Stores a note of this many characters, as the plugin would. */
const storeNote = (length: number) =>
  page.evaluate(
    (size) => chrome.storage.local.set({ 'plugin-data:quick-notes': { note: 'x'.repeat(size) } }),
    length,
  );

test("a plugin's options show how much of its storage it uses", async () => {
  await page.getByLabel('Options for Quick Notes').click();
  const options = page.locator('.plugin', { hasText: 'Quick Notes' });
  await options.getByText(/^Saved data: \d+ kB of 1 MB\.$/).waitFor();

  await storeNote(120 * 1024);
  await options.getByText('Saved data: 121 kB of 1 MB.').waitFor();
  assert.equal(await options.getByText('Almost full', { exact: false }).count(), 0);

  await storeNote(900 * 1024);
  await options.getByText('Almost full. Once it is full, Quick Notes cannot save more.').waitFor();
  if (SCREENSHOTS) await page.screenshot({ path: join(SCREENSHOTS, 'storage-plugin.png') });

  await storeNote(1024 * 1024 - 100);
  await options
    .getByText('Full. Quick Notes cannot save more until something it saved is removed.')
    .waitFor();
  await options.getByText('Saved data: 1 MB of 1 MB.').waitFor();

  await storeNote(10);
  await options.getByText('Saved data: 1 kB of 1 MB.').waitFor();
  assert.equal(await options.locator('.error').count(), 0);
});

test('the Backup tab shows the parts and the total, and follows changes', async () => {
  await page.getByRole('tab', { name: 'Backup', exact: true }).click();
  const section = page.locator('.usage');
  await section.waitFor();
  const rows = async () =>
    Object.fromEntries(
      await section
        .locator('div')
        .evaluateAll((divs) =>
          divs.map((div) => [
            div.querySelector('dt')!.textContent,
            div.querySelector('dd')!.textContent,
          ]),
        ),
    ) as Record<string, string>;
  const waitForRow = async (label: string, value: string) => {
    for (const end = Date.now() + 3000; (await rows())[label] !== value;) {
      assert.ok(Date.now() < end, `${label} showed ${(await rows())[label]}, not ${value}`);
      await page.waitForTimeout(20);
    }
  };
  const before = await rows();
  assert.deepEqual(Object.keys(before), [
    'Settings and options',
    'Background images',
    'Plugin code',
    'Plugin data',
    'Total',
  ]);
  assert.equal(before['Background images'], '0 kB');
  await page
    .getByText(/^Apart from the image, this uses .+ of the 10 MB this browser allows Atria\.$/)
    .waitFor();

  await storeNote(2 * 1024 * 1024);
  await waitForRow('Plugin data', '2 MB');
  assert.equal(await page.locator('.panel .error').count(), 0);
  if (SCREENSHOTS) await page.screenshot({ path: join(SCREENSHOTS, 'storage-backup.png') });

  await storeNote(9 * 1024 * 1024);
  await page
    .getByText('Atria has almost used the space this browser allows it.', { exact: false })
    .waitFor();

  // A background image counts, and removing it brings its part back to nothing.
  const setImage = (imageId: string | null) =>
    page.evaluate(async (id) => {
      if (id) {
        const db = await new Promise<IDBDatabase>((done, fail) => {
          const request = indexedDB.open('atria', 1);
          // As image.ts does, for a profile that has not stored an image yet.
          request.onupgradeneeded = () => request.result.createObjectStore('images');
          request.onsuccess = () => done(request.result);
          request.onerror = () => fail(request.error);
        });
        await new Promise((done) => {
          const transaction = db.transaction('images', 'readwrite');
          transaction.objectStore('images').put(new Blob([new Uint8Array(50 * 1024)]), id);
          transaction.oncomplete = done;
        });
        db.close();
      }
      const { settings } = await chrome.storage.local.get('settings');
      const { background } = settings as { background: object };
      await chrome.storage.local.set({
        settings: {
          ...(settings as object),
          background: { ...background, kind: id ? 'image' : 'color', imageId: id },
        },
      });
    }, imageId);
  await setImage('storage-test');
  await waitForRow('Background images', '50 kB');
  await setImage(null);
  await waitForRow('Background images', '0 kB');

  // Removing the data brings the numbers down at once.
  await page.evaluate(() => chrome.storage.local.remove('plugin-data:quick-notes'));
  await page.getByText('Atria has almost used', { exact: false }).waitFor({ state: 'detached' });
  await waitForRow('Plugin data', '0 kB');
});

test('in Persian the sizes use Persian digits and units', async () => {
  await page.evaluate(async () => {
    const { settings } = await chrome.storage.local.get('settings');
    await chrome.storage.local.set({ settings: { ...(settings as object), language: 'fa' } });
  });
  await page.waitForSelector('html[lang=fa]');
  await page.getByText('فضای ذخیره‌سازی').waitFor();
  const total = await page.locator('.usage div:last-child dd').textContent();
  assert.match(total ?? '', /[۰-۹]/);
  assert.doesNotMatch(total ?? '', /[0-9]/);
});
