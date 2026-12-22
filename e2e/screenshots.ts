/**
 * Takes the pictures for the stores and the README from the real extension: `npm run screenshots`.
 * They always show the same time, notes and bookmarks, so that only real changes show up in them.
 */
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import type { Page } from 'playwright-core';
import { launchWithExtension } from './chromium.ts';

const STORE = { width: 1280, height: 800 };
const README = { width: 1440, height: 900 };
const NOTE = {
  en: 'Book train tickets\nCall the framer\nWater the plants',
  fa: 'خرید بلیت قطار\nتماس با قاب‌ساز\nآب دادن به گلدان‌ها',
};
const PAGES = {
  en: ['Mail', 'Calendar', 'Documents', 'News', 'Maps'],
  fa: ['ایمیل', 'تقویم', 'سندها', 'خبرها', 'نقشه'],
};

const profile = await mkdtemp(join(tmpdir(), 'atria-screenshots-'));
const context = await launchWithExtension(profile, resolve('dist/e2e'), {
  viewport: STORE,
  colorScheme: 'light',
  locale: 'en-US',
});

const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true });
const tab = (page: Page, name: string) => page.getByRole('tab', { name, exact: true });
const plugin = (page: Page, id: string) => page.frameLocator(`iframe[data-plugin="${id}"]`);

async function shoot(page: Page, path: string) {
  // Widgets, the panel and the sky fade in.
  await page.waitForTimeout(1000);
  await page.screenshot({ path });
  console.log(path);
}

async function setBookmarks(page: Page, titles: string[]) {
  await page.evaluate(async (names) => {
    const [root] = await chrome.bookmarks.getTree();
    const bar = root!.children![0]!;
    for (const { id } of bar.children ?? []) await chrome.bookmarks.remove(id);
    for (const title of names) {
      await chrome.bookmarks.create({ parentId: bar.id, title, url: 'https://example.com/' });
    }
  }, titles);
}

/** Leaves the field, so that no outline or cursor is in the picture. */
async function writeNote(page: Page, text: string) {
  const note = plugin(page, 'quick-notes').getByRole('textbox');
  await note.fill(text);
  await note.blur();
  // The frame keeps the page's focus, which shows the widget's menu button, so the page lets go too.
  await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
  await page.waitForTimeout(300);
}

/** An evening in the mountains, drawn here so that no photo needs a license. */
async function drawMountains(page: Page): Promise<Buffer> {
  const bytes = await page.evaluate(async () => {
    const canvas = new OffscreenCanvas(2560, 1600);
    const draw = canvas.getContext('2d')!;
    const sky = draw.createLinearGradient(0, 0, 0, 1600);
    sky.addColorStop(0, '#f0b26f');
    sky.addColorStop(1, '#3b2f63');
    draw.fillStyle = sky;
    draw.fillRect(0, 0, 2560, 1600);
    const ridges: [string, [number, number][]][] = [
      [
        '#39406f',
        [
          [0, 1150],
          [480, 830],
          [900, 1090],
          [1380, 690],
          [1920, 1110],
          [2560, 800],
        ],
      ],
      [
        '#22233f',
        [
          [0, 1370],
          [670, 1105],
          [1280, 1360],
          [1890, 1150],
          [2560, 1340],
        ],
      ],
    ];
    for (const [color, points] of ridges) {
      draw.fillStyle = color;
      draw.beginPath();
      draw.moveTo(0, 1600);
      for (const [x, y] of points) draw.lineTo(x, y);
      draw.lineTo(2560, 1600);
      draw.fill();
    }
    const blob = await canvas.convertToBlob({ type: 'image/png' });
    return [...new Uint8Array(await blob.arrayBuffer())];
  });
  return Buffer.from(bytes);
}

try {
  await context.clock.setFixedTime(new Date(2026, 11, 21, 10, 42));
  const page = await context.newPage();
  await page.goto('chrome://newtab/');
  await page.waitForSelector('.background');
  await setBookmarks(page, PAGES.en);
  // A new install is welcomed; the pictures show the page as people keep it.
  await button(page, 'Close the welcome').click();
  await page.locator('.welcome').waitFor({ state: 'detached' });
  await shoot(page, 'store/screenshot-1-start.png');

  await button(page, 'Settings').click();
  await tab(page, 'Plugins').click();
  for (const name of ['Clock', 'Quick Notes', 'Bookmarks']) {
    await button(page, `Add ${name}`).click();
    if (name === 'Bookmarks') await shoot(page, 'store/screenshot-6-consent.png');
    await button(page, 'Add plugin').click();
    await page.getByRole('switch', { name: `Turn on ${name}` }).waitFor();
  }
  await page.keyboard.press('Escape');
  await writeNote(page, NOTE.en);
  await shoot(page, 'store/screenshot-2-plugins.png');
  await page.setViewportSize(README);
  await shoot(page, 'docs/screenshot.png');
  await page.setViewportSize(STORE);

  await button(page, 'Settings').click();
  await tab(page, 'Plugins').click();
  await button(page, 'Arrange widgets').click();
  const box = (await button(page, 'Move Quick Notes').boundingBox())!;
  await page.mouse.move(box.x + 40, box.y + 20);
  await page.mouse.down();
  await page.mouse.move(930, 560, { steps: 8 });
  await shoot(page, 'store/screenshot-3-arrange.png');
  await page.mouse.up();
  await page.waitForTimeout(900);
  await button(page, 'Done').click();

  await page.emulateMedia({ colorScheme: 'dark' });
  await button(page, 'Settings').click();
  await page.getByRole('radio', { name: 'Image', exact: true }).check();
  await page.locator('input[type=file]').setInputFiles({
    name: 'mountains.png',
    mimeType: 'image/png',
    buffer: await drawMountains(page),
  });
  await page.waitForSelector('.background-image');
  await shoot(page, 'store/screenshot-4-appearance.png');

  await page.emulateMedia({ colorScheme: 'light' });
  await page.getByRole('radio', { name: 'Open sky', exact: true }).check();
  await page.getByLabel('Language').selectOption('fa');
  await setBookmarks(page, PAGES.fa);
  await page.waitForTimeout(1000);
  await page.reload();
  await plugin(page, 'quick-notes').getByRole('textbox').waitFor();
  await writeNote(page, NOTE.fa);
  await shoot(page, 'store/screenshot-5-persian.png');
} finally {
  await context.close();
  await rm(profile, { recursive: true, force: true });
}
