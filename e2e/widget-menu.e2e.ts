/**
 * The menu on each widget: shown on hover or focus, and the short way to the widget's options, to
 * arranging it and to removing it. With the mouse and with the keyboard alone.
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

beforeEach(async () => {
  profile = await mkdtemp(join(tmpdir(), 'atria-widget-menu-'));
  context = await launchWithExtension(profile, resolve('dist/e2e'), {
    viewport: { width: 1200, height: 800 },
    colorScheme: 'light',
  });
});

afterEach(async () => {
  await context?.close();
  await rm(profile, { recursive: true, force: true });
  assert.deepEqual(errors.splice(0), []);
});

/** A new tab with the clock and Quick Notes, added the way a person would. */
async function openWithWidgets(): Promise<Page> {
  const page = await context.newPage();
  page.on('pageerror', (error) => errors.push(String(error)));
  await page.goto('chrome://newtab/');
  await page.waitForSelector('.background');
  await page.getByRole('button', { name: 'Add Clock', exact: true }).click();
  await page.getByRole('button', { name: 'Settings', exact: true }).click();
  await page.getByRole('tab', { name: 'Plugins', exact: true }).click();
  await page.getByRole('button', { name: 'Add Quick Notes' }).click();
  await page.getByRole('button', { name: 'Add plugin' }).click();
  await page.getByRole('switch', { name: 'Turn on Quick Notes' }).waitFor();
  await page.keyboard.press('Escape');
  await page.locator('dialog.panel').waitFor({ state: 'detached' });
  await page.locator('.widget.is-visible[data-widget=clock]').waitFor();
  await page.frameLocator('iframe[data-plugin=quick-notes]').getByRole('textbox').waitFor();
  // Away from every widget.
  await page.mouse.move(5, 790);
  return page;
}

const menuButton = (page: Page, name: string) =>
  page.getByRole('button', { name: `Manage ${name}`, exact: true });
const menuOf = (page: Page, name: string) => page.getByRole('group', { name, exact: true });
const opacity = (page: Page, name: string) =>
  menuButton(page, name).evaluate((node) => Number(getComputedStyle(node).opacity));
async function waitForOpacity(page: Page, name: string, value: number) {
  for (const end = Date.now() + 2000; (await opacity(page, name)) !== value;) {
    assert.ok(Date.now() < end, `the menu button of ${name} did not reach opacity ${value}`);
    await page.waitForTimeout(20);
  }
}
/** The name of what has the focus, which the page gives it in its own time. */
const focusedName = (page: Page) =>
  page.evaluate(() => {
    const active = document.activeElement;
    return active?.getAttribute('aria-label') ?? active?.textContent ?? null;
  });
async function waitForFocus(page: Page, name: string) {
  for (const end = Date.now() + 2000; (await focusedName(page)) !== name;) {
    assert.ok(Date.now() < end, `${name} did not get the focus, ${await focusedName(page)} did`);
    await page.waitForTimeout(20);
  }
}

test('the button shows on hover and while the focus is in the widget, and hides after', async () => {
  const page = await openWithWidgets();
  await waitForOpacity(page, 'Clock', 0);
  const clock = (await page.locator('[data-widget=clock]').boundingBox())!;
  await page.mouse.move(clock.x + clock.width / 2, clock.y + clock.height / 2);
  await waitForOpacity(page, 'Clock', 1);
  await waitForOpacity(page, 'Quick Notes', 0);
  await page.mouse.move(5, 790);
  await waitForOpacity(page, 'Clock', 0);

  // Typing in a note keeps the button of the note there, even with the pointer elsewhere.
  await page.frameLocator('iframe[data-plugin=quick-notes]').getByRole('textbox').click();
  await page.mouse.move(5, 790);
  await waitForOpacity(page, 'Quick Notes', 1);
  await page.locator('.search-input').focus();
  await waitForOpacity(page, 'Quick Notes', 0);
});

test('with the keyboard alone: open, move through, close, and the focus comes back', async () => {
  const page = await openWithWidgets();
  await menuButton(page, 'Clock').focus();
  await waitForOpacity(page, 'Clock', 1);
  await page.keyboard.press('Enter');
  const menu = menuOf(page, 'Clock');
  await menu.waitFor();
  assert.equal(await menuButton(page, 'Clock').getAttribute('aria-expanded'), 'true');
  // The clock's sizes come first, then what can be done with it; the keys go round.
  await waitForFocus(page, 'Small');
  for (const name of ['Medium', 'Large', 'Options', 'Move', 'Remove', 'Small']) {
    await page.keyboard.press('ArrowDown');
    await waitForFocus(page, name);
  }
  await page.keyboard.press('ArrowUp');
  await waitForFocus(page, 'Remove');
  if (SCREENSHOTS) await page.screenshot({ path: join(SCREENSHOTS, 'widget-menu.png') });
  await page.keyboard.press('Escape');
  await menu.waitFor({ state: 'detached' });
  await waitForFocus(page, 'Manage Clock');
  assert.equal(await menuButton(page, 'Clock').getAttribute('aria-expanded'), 'false');

  // The same button closes it again, and a press beside it does too.
  await menuButton(page, 'Clock').click();
  await menu.waitFor();
  await menuButton(page, 'Clock').click();
  await menu.waitFor({ state: 'detached' });
  await menuButton(page, 'Clock').click();
  await menu.waitFor();
  await page.mouse.click(5, 790);
  await menu.waitFor({ state: 'detached' });
});

test('Options opens the same options as Settings, and changes apply at once', async () => {
  const page = await openWithWidgets();
  await menuButton(page, 'Clock').focus();
  await page.keyboard.press('Enter');
  await menuOf(page, 'Clock').getByRole('button', { name: 'Options', exact: true }).click();
  await page.getByRole('tab', { name: 'Plugins', selected: true }).waitFor();
  const summary = page.getByLabel('Options for Clock');
  await waitForFocus(page, 'Options for Clock');
  assert.equal(
    await summary.evaluate((node) => (node.parentElement as HTMLDetailsElement).open),
    true,
  );
  await page.getByRole('switch', { name: 'Show seconds' }).click();
  for (const end = Date.now() + 5000; ;) {
    const stored = await page.evaluate(async () => {
      const { 'plugin-config:clock': config } =
        await chrome.storage.local.get('plugin-config:clock');
      return (config as { showSeconds?: boolean } | undefined)?.showSeconds;
    });
    if (stored === true) break;
    assert.ok(Date.now() < end, 'the option was not saved');
    await page.waitForTimeout(20);
  }
  await page.keyboard.press('Escape');
  await page.locator('dialog.panel').waitFor({ state: 'detached' });
  await waitForFocus(page, 'Manage Clock');
});

test('Move starts arranging with this widget selected', async () => {
  const page = await openWithWidgets();
  await menuButton(page, 'Quick Notes').focus();
  await page.keyboard.press('Enter');
  await menuOf(page, 'Quick Notes').getByRole('button', { name: 'Move', exact: true }).click();
  await page.locator('dialog.arrange').waitFor();
  await waitForFocus(page, 'Move Quick Notes');
  const before = (await page.locator('[data-widget=quick-notes]').boundingBox())!;
  await page.keyboard.press('Shift+ArrowRight');
  await page.getByRole('button', { name: 'Done' }).click();
  await page.locator('dialog.arrange').waitFor({ state: 'detached' });
  await page.locator('[data-slot=free] [data-widget=quick-notes].is-visible').waitFor();
  const after = (await page.locator('[data-widget=quick-notes]').boundingBox())!;
  assert.ok(after.x > before.x + 30, `moved from ${before.x} to ${after.x}`);
  await waitForFocus(page, 'Manage Quick Notes');

  // Freely placed, it has its menu all the same.
  await menuButton(page, 'Quick Notes').click();
  await menuOf(page, 'Quick Notes').waitFor();
});

test('Remove asks first, and then deletes the plugin and its data', async () => {
  const page = await openWithWidgets();
  const note = page.frameLocator('iframe[data-plugin=quick-notes]').getByRole('textbox');
  await note.fill('Something to lose');
  await menuButton(page, 'Quick Notes').click();
  const menu = menuOf(page, 'Quick Notes');
  await menu.getByRole('button', { name: 'Remove', exact: true }).click();
  await menu.getByRole('button', { name: 'Keep' }).click();
  await waitForFocus(page, 'Remove');
  await menu.getByRole('button', { name: 'Remove', exact: true }).click();
  await menu.getByRole('button', { name: 'Remove and delete its data' }).click();
  await page.locator('[data-widget=quick-notes]').waitFor({ state: 'detached' });
  await menu.waitFor({ state: 'detached' });
  const left = await page.evaluate(async () =>
    Object.keys(await chrome.storage.local.get(null)).filter((key) => key.includes('quick-notes')),
  );
  assert.deepEqual(left, []);
  await page.locator('[data-widget=clock].is-visible').waitFor();
});

test('in one column there is nothing to arrange, so no Move', async () => {
  const page = await openWithWidgets();
  await page.setViewportSize({ width: 600, height: 800 });
  await menuButton(page, 'Clock').click();
  await menuOf(page, 'Clock').getByRole('button', { name: 'Options', exact: true }).waitFor();
  assert.equal(
    await menuOf(page, 'Clock').getByRole('button', { name: 'Move', exact: true }).count(),
    0,
  );
});

test('a plugin cannot reach the menu of its widget', async () => {
  const page = await openWithWidgets();
  const frame = page.frames().find((each) => each.url().endsWith('sandbox.html'))!;
  const reached = await frame.evaluate(() => {
    try {
      return Boolean(window.parent.document.querySelector('[data-widget-menu]'));
    } catch {
      return false;
    }
  });
  assert.equal(reached, false);
});

test('the menu has no accessibility problems, in either language and theme', async () => {
  const { source } = createRequire(import.meta.url)('axe-core') as { source: string };
  const page = await openWithWidgets();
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
      await page.waitForSelector(`html[lang=${language}][data-scheme=${theme}]`);
      const name = language === 'fa' ? 'ساعت' : 'Clock';
      const button = page.getByRole('button', {
        name: language === 'fa' ? `مدیریت ${name}` : `Manage ${name}`,
        exact: true,
      });
      await button.click();
      await menuOf(page, name).waitFor();
      // Colors move for 700ms when the theme changes.
      await page.waitForTimeout(800);
      if (SCREENSHOTS) {
        await page.screenshot({ path: join(SCREENSHOTS, `widget-menu-${language}-${theme}.png`) });
      }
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
      await page.keyboard.press('Escape');
      await menuOf(page, name).waitFor({ state: 'detached' });
    }
  }
  assert.deepEqual(problems, []);
});
