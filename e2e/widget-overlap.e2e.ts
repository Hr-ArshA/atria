/**
 * Widgets in the fixed places never cover each other or the search bar: with every included plugin
 * and a long task list, at common window sizes. Where the corners do not fit beside the search bar
 * the page has one column, and where two corners do not fit above each other one of them scrolls.
 */
import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { after, before, test } from 'node:test';
import type { BrowserContext, Page } from 'playwright-core';
import { launchWithExtension } from './chromium.ts';

const { SCREENSHOTS } = process.env;
const PLUGINS = ['Clock', 'Calendar', 'Weather', 'Focus', 'Quick Notes', 'Tasks', 'Bookmarks'];
let context: BrowserContext;
let profile: string;
let page: Page;

before(async () => {
  profile = await mkdtemp(join(tmpdir(), 'atria-overlap-'));
  context = await launchWithExtension(profile, resolve('dist/e2e'), {
    viewport: { width: 1280, height: 720 },
    colorScheme: 'light',
  });
  page = await context.newPage();
  await page.goto('chrome://newtab/');
  await page.waitForSelector('.background');
  await page.getByRole('button', { name: 'Settings', exact: true }).click();
  await page.getByRole('tab', { name: 'Plugins', exact: true }).click();
  for (const name of PLUGINS) {
    await page.getByRole('button', { name: `Add ${name}` }).click();
    await page.getByRole('button', { name: 'Add plugin' }).click();
    await page.getByRole('switch', { name: `Turn on ${name}` }).waitFor();
  }
  await page.evaluate(async () => {
    const tasks = Array.from({ length: 12 }, (_, i) => ({ id: `t${i}`, text: `Task ${i + 1}` }));
    await chrome.storage.local.set({ 'plugin-data:tasks': { tasks } });
  });
  await page.keyboard.press('Escape');
});

after(async () => {
  await context?.close();
  await rm(profile, { recursive: true, force: true });
});

/** Waits until every widget shows, then describes the page. */
async function layoutAt(width: number, height: number) {
  await page.setViewportSize({ width, height });
  await page.reload();
  await page.waitForSelector('.background');
  await page.waitForFunction(
    (count) => document.querySelectorAll('.widget.is-visible').length === count,
    PLUGINS.length,
  );
  // The tasks have loaded, and the layout has caught up with the last change.
  await page.frameLocator('iframe[data-plugin=tasks]').locator('li').nth(11).waitFor();
  await page.waitForTimeout(400);
  return page.evaluate(() => {
    // What shows of each widget, cut to its corner where that scrolls.
    const shown = (element: HTMLElement) => {
      const box = element.getBoundingClientRect();
      const slot = element.parentElement!;
      if (getComputedStyle(slot).overflowY !== 'auto') return box;
      const clip = slot.getBoundingClientRect();
      const top = Math.max(box.top, clip.top + 12);
      const bottom = Math.min(box.bottom, clip.bottom - 12);
      return new DOMRect(box.left, top, box.width, Math.max(0, bottom - top));
    };
    const boxes = [...document.querySelectorAll<HTMLElement>('.widget.is-visible')].map(
      (widget) => ({ name: widget.querySelector('iframe')!.dataset.plugin!, box: shown(widget) }),
    );
    boxes.push({ name: 'search', box: document.querySelector('.search')!.getBoundingClientRect() });
    const overlaps: string[] = [];
    for (const [index, a] of boxes.entries()) {
      for (const b of boxes.slice(index + 1)) {
        const across = Math.min(a.box.right, b.box.right) - Math.max(a.box.left, b.box.left);
        const down = Math.min(a.box.bottom, b.box.bottom) - Math.max(a.box.top, b.box.top);
        if (across > 0 && down > 0) overlaps.push(`${a.name} and ${b.name}`);
      }
    }
    const top = (name: string) => boxes.find((each) => each.name === name)!.box.top;
    return {
      column: document.querySelector('.page')!.hasAttribute('data-column'),
      scrolls: [...document.querySelectorAll<HTMLElement>('[data-scroll]')].map(
        (slot) => slot.dataset.slot,
      ),
      overlaps,
      // In one column the order is the wide page's from top to bottom.
      order: ['clock', 'search', 'bookmarks'].sort((a, b) => top(a) - top(b)),
      // Where the middle of the search bar is, from the middle of the window.
      offCenter: Math.round(top('search') + 30 - innerHeight / 2),
      // The widgets that do not come after the search bar and the ones below it.
      before: boxes
        .filter(({ name }) => !['clock', 'search', 'bookmarks'].includes(name))
        .filter(({ box }) => box.top < top('bookmarks'))
        .map(({ name }) => name),
    };
  });
}

for (const [width, height, column, scrolls] of [
  [900, 700, true, []],
  [1024, 768, true, []],
  [1280, 720, false, ['bottom-right']],
  [1440, 900, false, ['bottom-right']],
  [1920, 1080, false, []],
] as const) {
  test(`nothing is covered at ${width} by ${height}`, async () => {
    const layout = await layoutAt(width, height);
    if (SCREENSHOTS) {
      await page.screenshot({ path: join(SCREENSHOTS, `overlap-${width}x${height}.png`) });
    }
    assert.deepEqual(layout.overlaps, []);
    assert.equal(layout.column, column);
    assert.deepEqual(layout.scrolls, scrolls);
    assert.deepEqual(layout.order, ['clock', 'search', 'bookmarks']);
    if (column) {
      // The first screen is the wide page's: the search bar in the middle, the corners after it.
      assert.equal(layout.offCenter, 0);
      assert.deepEqual(layout.before, []);
    }
  });
}

test('while arranging, the page keeps the places the widgets are moved between', async () => {
  await layoutAt(1024, 768);
  await page.getByRole('button', { name: 'Settings', exact: true }).click();
  await page.getByRole('tab', { name: 'Plugins', exact: true }).click();
  await page.getByRole('button', { name: 'Arrange widgets' }).click();
  await page.waitForFunction(() => !document.querySelector('.page')!.hasAttribute('data-column'));
  await page.keyboard.press('Escape');
  await page.waitForFunction(() => document.querySelector('.page')!.hasAttribute('data-column'));
});
