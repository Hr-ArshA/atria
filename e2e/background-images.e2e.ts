/**
 * Several background images: each keeps its own size, a new tab can show the next one, and the ink
 * of the image a tab shows is right from its first frame.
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
let setup: Page;
const errors: string[] = [];

before(async () => {
  profile = await mkdtemp(join(tmpdir(), 'atria-images-'));
  context = await launchWithExtension(profile, resolve('dist/e2e'), {
    viewport: { width: 1200, height: 800 },
    colorScheme: 'light',
  });
  // Records every ground ink a page takes, from before its first frame.
  await context.addInitScript(() => {
    const grounds: string[] = [];
    Object.assign(window, { grounds });
    new MutationObserver(() => {
      const { ground } = document.documentElement.dataset;
      if (ground && grounds.at(-1) !== ground) grounds.push(ground);
    }).observe(document, { subtree: true, attributeFilter: ['data-ground'] });
  });
  setup = await openTab();
});

after(async () => {
  await context?.close();
  await rm(profile, { recursive: true, force: true });
  assert.deepEqual(errors, []);
});

async function openTab(): Promise<Page> {
  const page = await context.newPage();
  page.on('pageerror', (error) => errors.push(String(error)));
  await page.goto('chrome://newtab/');
  await page.waitForSelector('.background');
  return page;
}
const grounds = (page: Page) =>
  page.evaluate(() => (window as unknown as { grounds: string[] }).grounds);
/** The stored background, as the page stored it; read loosely, for checks only. */
const background = (page: Page): Promise<Record<string, any>> =>
  page.evaluate(
    async () => ((await chrome.storage.local.get('settings')).settings as any).background,
  );
const storedImages = (page: Page) =>
  page.evaluate(
    () =>
      new Promise<number>((done) => {
        const open = indexedDB.open('atria');
        open.onsuccess = () => {
          const count = open.result.transaction('images').objectStore('images').count();
          count.onsuccess = () => {
            open.result.close();
            done(count.result);
          };
        };
      }),
  );

async function waitFor<T>(read: () => Promise<T>, check: (value: T) => boolean) {
  for (const end = Date.now() + 10_000; !check(await read());) {
    assert.ok(Date.now() < end, 'not in time');
    await setup.waitForTimeout(20);
  }
}

/** A plain image of one color, as a PNG file. */
async function plain(color: string) {
  const bytes = await setup.evaluate(async (fill) => {
    const canvas = new OffscreenCanvas(64, 40);
    const context = canvas.getContext('2d')!;
    context.fillStyle = fill;
    context.fillRect(0, 0, 64, 40);
    const blob = await canvas.convertToBlob({ type: 'image/png' });
    return [...new Uint8Array(await blob.arrayBuffer())];
  }, color);
  return { name: `${color}.png`, mimeType: 'image/png', buffer: Buffer.from(bytes) };
}

async function upload(color: string, count: number) {
  await setup.locator('input[type=file]').setInputFiles(await plain(color));
  await setup.getByRole('button', { name: `Image ${count} of ${count}` }).waitFor();
}

test('images are added one after another, and each keeps its own size', async () => {
  await setup.getByRole('button', { name: 'Settings', exact: true }).click();
  await setup.getByRole('tab', { name: 'Appearance', exact: true }).click();
  await setup.getByRole('radio', { name: 'Image', exact: true }).check();
  await setup.getByText('Choose an image').waitFor();
  await upload('white', 1);
  await setup.getByText('Add an image').waitFor();
  assert.equal(await setup.getByRole('radiogroup').count(), 0);
  await upload('black', 2);

  // The image just added is the one being set.
  const second = setup.getByRole('button', { name: 'Image 2 of 2' });
  assert.equal(await second.getAttribute('aria-pressed'), 'true');
  await setup.getByRole('group', { name: 'Size of image 2' }).getByLabel('Tile').check();
  await waitFor(
    () => background(setup),
    (value) => value.more[0]?.fit === 'tile',
  );
  const stored = await background(setup);
  assert.equal(stored.fit, 'cover', 'the first image keeps its size');
  assert.equal(stored.rotate, 'off');
  assert.equal(await storedImages(setup), 2);
  if (SCREENSHOTS) await setup.screenshot({ path: join(SCREENSHOTS, 'images-panel.png') });
});

test('a new image in each tab, with its own ink from the first frame', async () => {
  await setup.getByRole('group', { name: 'Change the image' }).getByLabel('Each new tab').check();
  await waitFor(
    () => background(setup),
    (value) => value.rotate === 'tab',
  );
  const first = await openTab();
  const second = await openTab();
  const inks = [];
  for (const page of [first, second]) {
    await page.locator('.background-image').waitFor();
    const ink = await grounds(page);
    assert.equal(ink.length, 1, `one ink from the start, not ${ink.join(' then ')}`);
    inks.push(ink[0]);
  }
  assert.deepEqual(inks.toSorted(), ['dark', 'light'], 'one tab shows each image');
  // The black image, set to tile, keeps that in the tab that shows it.
  const dark = inks[0] === 'dark' ? first : second;
  assert.equal(
    await dark.locator('.background-image').evaluate((node) => node.style.backgroundRepeat),
    'repeat',
  );
  await dark.reload();
  await dark.locator('.background-image').waitFor();
  assert.deepEqual(await grounds(dark), ['dark'], 'a reload keeps the image of the tab');
  if (SCREENSHOTS) await dark.screenshot({ path: join(SCREENSHOTS, 'images-tab.png') });
  await first.close();
  await second.close();
});

test('there is a limit, and a removed image is gone from storage', async () => {
  for (const [n, color] of ['red', 'green', 'blue'].entries()) await upload(color, n + 3);
  assert.equal(await setup.getByText('Add an image').count(), 0);
  await setup.getByText('That is the most Atria keeps: 5 images.').waitFor();

  await setup.getByRole('button', { name: 'Image 1 of 5' }).click();
  await setup.getByRole('button', { name: 'Remove image 1' }).click();
  await setup.getByRole('button', { name: 'Image 4 of 4' }).waitFor();
  // The next image is selected, and is first now.
  assert.equal(
    await setup.getByRole('button', { name: 'Image 1 of 4' }).getAttribute('aria-pressed'),
    'true',
  );
  await waitFor(
    () => storedImages(setup),
    (count) => count === 4,
  );
  const stored = await background(setup);
  assert.equal(stored.fit, 'tile', 'the black image, now first, still tiles');
  assert.equal(stored.more.length, 3);

  for (let left = 4; left > 0; left--) {
    await setup.getByRole('button', { name: `Remove image 1` }).click();
    if (left > 1)
      await setup.getByRole('button', { name: `Image ${left - 1} of ${left - 1}` }).waitFor();
  }
  await waitFor(
    () => background(setup),
    (value) => value.kind === 'default' && value.imageId === null,
  );
  await waitFor(
    () => storedImages(setup),
    (count) => count === 0,
  );
});
