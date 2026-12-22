/**
 * The included Tasks plugin: adding, ticking, editing, reordering with the keyboard and the pointer,
 * removing and clearing, kept across reloads and in step between tabs.
 */
import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { after, before, test } from 'node:test';
import type { BrowserContext, FrameLocator, Page } from 'playwright-core';
import { launchWithExtension } from './chromium.ts';

const { SCREENSHOTS } = process.env;
let context: BrowserContext;
let profile: string;
let page: Page;
const errors: string[] = [];

before(async () => {
  profile = await mkdtemp(join(tmpdir(), 'atria-tasks-'));
  context = await launchWithExtension(profile, resolve('dist/e2e'), {
    viewport: { width: 1200, height: 900 },
    colorScheme: 'light',
  });
  page = await openTab();
  await page.getByRole('button', { name: 'Settings', exact: true }).click();
  await page.getByRole('tab', { name: 'Plugins', exact: true }).click();
  await page.getByRole('button', { name: 'Add Tasks' }).click();
  await page.getByRole('button', { name: 'Add plugin' }).click();
  await page.getByRole('switch', { name: 'Turn on Tasks' }).waitFor();
  await page.keyboard.press('Escape');
  await page.locator('dialog.panel').waitFor({ state: 'detached' });
});

after(async () => {
  await context?.close();
  await rm(profile, { recursive: true, force: true });
  assert.deepEqual(errors, []);
});

async function openTab(): Promise<Page> {
  const tab = await context.newPage();
  tab.on('pageerror', (error) => errors.push(String(error)));
  await tab.goto('chrome://newtab/');
  await tab.waitForSelector('.background');
  return tab;
}

const tasksIn = (tab: Page) => tab.frameLocator('iframe[data-plugin=tasks]');
/** The tasks as shown, done ones marked with a tick. */
const shown = (frame: FrameLocator) =>
  frame.locator('li').evaluateAll((items) =>
    items.map((item) => {
      const text = item.querySelector<HTMLInputElement>('input[type=text]')!.value;
      return item.classList.contains('done') ? `${text} ✓` : text;
    }),
  );
async function waitForShown(frame: FrameLocator, expected: string[]) {
  for (const end = Date.now() + 3000; ;) {
    const now = await shown(frame);
    if (JSON.stringify(now) === JSON.stringify(expected)) return;
    assert.ok(Date.now() < end, `shown: ${JSON.stringify(now)}`);
    await page.waitForTimeout(20);
  }
}
const stored = (tab: Page) =>
  tab.evaluate(async () => {
    const { 'plugin-data:tasks': data } = await chrome.storage.local.get('plugin-data:tasks');
    return ((data as { tasks?: { text: string; done: boolean }[] } | undefined)?.tasks ?? []).map(
      ({ text, done }) => (done ? `${text} ✓` : text),
    );
  });
async function waitForStored(tab: Page, expected: string[]) {
  for (const end = Date.now() + 3000; ;) {
    const now = await stored(tab);
    if (JSON.stringify(now) === JSON.stringify(expected)) return;
    assert.ok(Date.now() < end, `stored: ${JSON.stringify(now)}`);
    await tab.waitForTimeout(20);
  }
}

test('tasks are added, ticked and cleared', async () => {
  const frame = tasksIn(page);
  const field = frame.getByRole('textbox', { name: 'Add a task' });
  for (const text of ['Water the plants', 'Call the bank', 'Book a table']) {
    await field.fill(text);
    await field.press('Enter');
  }
  await waitForShown(frame, ['Water the plants', 'Call the bank', 'Book a table']);
  await frame.getByRole('checkbox', { name: 'Done: Water the plants' }).check();
  await waitForShown(frame, ['Call the bank', 'Book a table', 'Water the plants ✓']);
  await waitForStored(page, ['Call the bank', 'Book a table', 'Water the plants ✓']);
  if (SCREENSHOTS) await page.screenshot({ path: join(SCREENSHOTS, 'tasks.png') });

  await frame.getByRole('button', { name: 'Clear done tasks (1)' }).click();
  await waitForShown(frame, ['Call the bank', 'Book a table']);
  assert.equal(await frame.getByRole('button', { name: /Clear done/ }).isVisible(), false);
});

test('a task is edited in place, and emptied it is removed', async () => {
  const frame = tasksIn(page);
  const text = frame.locator('li').first().getByRole('textbox', { name: 'Task' });
  await text.fill('Call the bank before noon');
  await text.press('Enter');
  await waitForStored(page, ['Call the bank before noon', 'Book a table']);
  await frame.getByRole('checkbox', { name: 'Done: Call the bank before noon' }).waitFor();

  await frame.getByRole('textbox', { name: 'Add a task' }).fill('Something else');
  await frame.getByRole('textbox', { name: 'Add a task' }).press('Enter');
  const last = frame.locator('li').last().getByRole('textbox', { name: 'Task' });
  await last.fill('');
  await last.press('Enter');
  await waitForStored(page, ['Call the bank before noon', 'Book a table']);
});

test('tasks are reordered with the keyboard and with the pointer', async () => {
  const frame = tasksIn(page);
  await frame.getByRole('textbox', { name: 'Add a task' }).fill('Pay the rent');
  await frame.getByRole('textbox', { name: 'Add a task' }).press('Enter');
  await waitForShown(frame, ['Call the bank before noon', 'Book a table', 'Pay the rent']);

  const handle = frame.getByRole('button', { name: 'Move Pay the rent', exact: true });
  await handle.focus();
  await page.keyboard.press('ArrowUp');
  await page.keyboard.press('ArrowUp');
  await waitForShown(frame, ['Pay the rent', 'Call the bank before noon', 'Book a table']);
  await frame.getByText('Pay the rent: 1 of 3.').waitFor({ state: 'attached' });
  // The focus stays with the task, so it can be moved on.
  assert.equal(await frame.locator(':focus').getAttribute('aria-label'), 'Move Pay the rent');

  const from = (await frame
    .getByRole('button', { name: 'Move Pay the rent', exact: true })
    .boundingBox())!;
  const to = (await frame.locator('li').last().boundingBox())!;
  await page.mouse.move(from.x + from.width / 2, from.y + from.height / 2);
  await page.mouse.down();
  await page.mouse.move(from.x + from.width / 2, to.y + to.height - 4, { steps: 8 });
  await page.mouse.up();
  await waitForShown(frame, ['Call the bank before noon', 'Book a table', 'Pay the rent']);
  await waitForStored(page, ['Call the bank before noon', 'Book a table', 'Pay the rent']);
});

test('a task is removed with its button, and the focus moves on', async () => {
  const frame = tasksIn(page);
  await frame.locator('li').first().hover();
  await frame.getByRole('button', { name: 'Remove Call the bank before noon' }).click();
  await waitForShown(frame, ['Book a table', 'Pay the rent']);
  assert.equal(await frame.locator(':focus').getAttribute('aria-label'), 'Remove Book a table');
});

test('tasks survive a reload and follow changes in other tabs', async () => {
  const other = await openTab();
  const there = tasksIn(other);
  await waitForShown(there, ['Book a table', 'Pay the rent']);
  await there.getByRole('checkbox', { name: 'Done: Book a table' }).check();
  await waitForShown(tasksIn(page), ['Pay the rent', 'Book a table ✓']);
  await other.close();

  await page.reload();
  await page.waitForSelector('.background');
  await waitForShown(tasksIn(page), ['Pay the rent', 'Book a table ✓']);
});

test('done tasks can be hidden', async () => {
  await page.evaluate(() =>
    chrome.storage.local.set({ 'plugin-config:tasks': { hideDone: true } }),
  );
  await waitForShown(tasksIn(page), ['Pay the rent']);
  await tasksIn(page).getByRole('button', { name: 'Clear done tasks (1)' }).waitFor();
  await page.evaluate(() =>
    chrome.storage.local.set({ 'plugin-config:tasks': { hideDone: false } }),
  );
  await waitForShown(tasksIn(page), ['Pay the rent', 'Book a table ✓']);
});

test('in Persian the list is right to left and translated', async () => {
  await page.evaluate(async () => {
    const { settings } = await chrome.storage.local.get('settings');
    await chrome.storage.local.set({ settings: { ...(settings as object), language: 'fa' } });
  });
  const frame = tasksIn(page);
  await frame.getByRole('textbox', { name: 'کاری اضافه کنید' }).waitFor();
  assert.equal(await frame.locator('html').getAttribute('dir'), 'rtl');
  await frame.getByRole('button', { name: 'پاک کردن کارهای انجام‌شده (۱)' }).waitFor();
  if (SCREENSHOTS) {
    // The widget fades in again after the restart that a new language takes.
    await page.waitForTimeout(800);
    await page.screenshot({ path: join(SCREENSHOTS, 'tasks-fa.png') });
  }
});
