/**
 * Records what a release of Atria stores, for the upgrade test in data-upgrade.e2e.ts. Build the
 * release for tests and point this at the result:
 *
 *   git worktree add /tmp/atria-old v0.3.2 && cd /tmp/atria-old && npm ci
 *   node scripts/build.mjs --target=e2e && cd -
 *   node e2e/upgrade-fixture.ts /tmp/atria-old/dist/e2e
 *
 * It sets Atria up the way a person would, through the page, and writes
 * e2e/fixtures/upgrade/<version>.json. Add one for every release that changes what is stored.
 */
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import type { Page } from 'playwright-core';
import { launchWithExtension } from './chromium.ts';

const [extension] = process.argv.slice(2);
if (!extension) throw new Error('Pass the dist/e2e folder of the release.');
export const NOTE = 'Bring the plants in\nگلدان‌ها را بیاور';

const profile = await mkdtemp(join(tmpdir(), 'atria-upgrade-'));
const context = await launchWithExtension(profile, resolve(extension), {
  viewport: { width: 1440, height: 900 },
  colorScheme: 'light',
  locale: 'en-US',
});
const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true });
const tab = (page: Page, name: string) => page.getByRole('tab', { name, exact: true });
const settled = (page: Page) => page.waitForTimeout(800);

try {
  const page = await context.newPage();
  await page.goto('chrome://newtab/');
  await page.waitForSelector('.background');

  await button(page, 'Settings').click();
  await tab(page, 'Plugins').click();
  for (const name of ['Clock', 'Quick Notes', 'Bookmarks']) {
    await button(page, `Add ${name}`).click();
    await button(page, 'Add plugin').click();
    await page.getByRole('switch', { name: `Turn on ${name}` }).waitFor();
  }
  // A plugin from a folder, whose code lives in storage.
  await page.locator('input[webkitdirectory]').setInputFiles(resolve('e2e/fixtures/saver'));
  await button(page, 'Add plugin').click();
  await page.getByRole('switch', { name: 'Turn on Saver' }).waitFor();

  await page.getByLabel('Options for Clock').click();
  await page.getByLabel('Hours').selectOption('h23');
  await page.getByLabel('Show seconds').check();
  await page.getByLabel('Options for Quick Notes').click();
  await page
    .locator('.plugin', { hasText: 'Quick Notes' })
    .getByLabel('Position')
    .selectOption('top-left');
  await page.getByRole('switch', { name: 'Turn on Bookmarks' }).uncheck();
  await settled(page);
  await page.keyboard.press('Escape');

  const note = page.frameLocator('iframe[data-plugin=quick-notes]').getByRole('textbox');
  await note.fill(NOTE);
  await note.blur();

  // The clock goes where the user puts it.
  await button(page, 'Settings').click();
  await tab(page, 'Plugins').click();
  await button(page, 'Arrange widgets').click();
  await button(page, 'Move Clock').focus();
  for (let i = 0; i < 4; i++) await page.keyboard.press('Shift+ArrowLeft');
  await settled(page);
  await button(page, 'Done').click();

  await button(page, 'Settings').click();
  await tab(page, 'Appearance').click();
  await page.getByRole('radio', { name: 'Dark', exact: true }).check();
  await page.getByRole('radio', { name: 'Image', exact: true }).check();
  const image = await page.evaluate(async () => {
    const canvas = new OffscreenCanvas(48, 30);
    const draw = canvas.getContext('2d')!;
    draw.fillStyle = '#284a70';
    draw.fillRect(0, 0, 48, 30);
    draw.fillStyle = '#f0b26f';
    draw.fillRect(0, 0, 48, 12);
    return [
      ...new Uint8Array(await (await canvas.convertToBlob({ type: 'image/png' })).arrayBuffer()),
    ];
  });
  await page
    .locator('input[type=file]')
    .setInputFiles({ name: 'sky.png', mimeType: 'image/png', buffer: Buffer.from(image) });
  await page.locator('.background-image').waitFor();
  await page.getByLabel('Language').selectOption('fa');
  await settled(page);
  await page.keyboard.press('Escape');
  await settled(page);

  const stored = await page.evaluate(async () => {
    const toDataUri = (blob: Blob) =>
      new Promise<string>((done) => {
        const reader = new FileReader();
        reader.onload = () => done(reader.result as string);
        reader.readAsDataURL(blob);
      });
    const db = await new Promise<IDBDatabase>((done, fail) => {
      const request = indexedDB.open('atria');
      request.onsuccess = () => done(request.result);
      request.onerror = () => fail(request.error);
    });
    const entries = await new Promise<[IDBValidKey, Blob][]>((done, fail) => {
      const store = db.transaction('images').objectStore('images');
      const keys = store.getAllKeys();
      const values = store.getAll();
      values.onsuccess = () => done(keys.result.map((key, i) => [key, values.result[i]]));
      values.onerror = () => fail(values.error);
    });
    db.close();
    return {
      version: chrome.runtime.getManifest().version,
      storage: await chrome.storage.local.get(null),
      images: Object.fromEntries(
        await Promise.all(entries.map(async ([key, blob]) => [key, await toDataUri(blob)])),
      ),
      localStorage: Object.fromEntries(
        Object.entries(localStorage).filter(([key]) => key.startsWith('atria:')),
      ),
    };
  });
  const path = `e2e/fixtures/upgrade/${stored.version}.json`;
  await writeFile(path, `${JSON.stringify(stored, null, 2)}\n`);
  console.log(path);
} finally {
  await context.close();
  await rm(profile, { recursive: true, force: true });
}
