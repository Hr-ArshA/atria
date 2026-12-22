/**
 * Motion in the included widgets follows docs/design.md: Calendar slides a new month in from the
 * side it lies on, mirrored right to left, and Focus slides its mark to the mode the user picks.
 * Only the user's own actions move anything, and nothing moves with reduced motion.
 */
import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { after, before, test } from 'node:test';
import type { BrowserContext, FrameLocator, Page } from 'playwright-core';
import { launchWithExtension } from './chromium.ts';

let context: BrowserContext;
let profile: string;
let page: Page;

const calendar = () => page.frameLocator('iframe[data-plugin=calendar]');
const focus = () => page.frameLocator('iframe[data-plugin=focus-timer]');

/** Records each animation a plugin starts: the element's tag and how far it starts to the side. */
async function record(frame: FrameLocator) {
  await frame.locator('html').evaluate(() => {
    const started: string[] = [];
    Object.assign(window, { started });
    const animate = Element.prototype.animate;
    Element.prototype.animate = function (keyframes, options) {
      const first = (Array.isArray(keyframes) ? keyframes[0] : undefined) as Keyframe | undefined;
      const side = /translateX\((-?\d+)px\)/.exec(String(first?.transform ?? ''))?.[1];
      started.push(`${this.tagName.toLowerCase()}${side === undefined ? '' : ` ${side}`}`);
      return animate.call(this, keyframes, options);
    };
  });
}
const started = (frame: FrameLocator) =>
  frame
    .locator('html')
    .evaluate(() => (window as unknown as { started: string[] }).started.splice(0));

before(async () => {
  profile = await mkdtemp(join(tmpdir(), 'atria-motion-'));
  context = await launchWithExtension(profile, resolve('dist/e2e'), {
    viewport: { width: 1280, height: 800 },
    colorScheme: 'light',
  });
  page = await context.newPage();
  await page.goto('chrome://newtab/');
  await page.getByRole('button', { name: 'Settings', exact: true }).click();
  await page.getByRole('tab', { name: 'Plugins', exact: true }).click();
  for (const name of ['Calendar', 'Focus']) {
    await page.getByRole('button', { name: `Add ${name}` }).click();
    await page.getByRole('button', { name: 'Add plugin' }).click();
    await page.getByRole('switch', { name: `Turn on ${name}` }).waitFor();
  }
  await page.keyboard.press('Escape');
  await calendar().getByRole('button', { name: 'Next month' }).waitFor();
  await focus().getByRole('button', { name: 'Short break' }).waitFor();
});

after(async () => {
  await context?.close();
  await rm(profile, { recursive: true, force: true });
});

test('a new month slides in from the side it lies on', async () => {
  await record(calendar());
  const heading = calendar().getByRole('heading', { level: 2 });
  const now = await heading.textContent();

  // Today on today's month changes nothing, so nothing moves.
  await calendar().getByRole('button', { name: 'Today' }).click();
  assert.deepEqual(await started(calendar()), []);

  await calendar().getByRole('button', { name: 'Next month' }).click();
  assert.notEqual(await heading.textContent(), now);
  // The title and the days come in from the end of the line, from the right.
  assert.deepEqual(await started(calendar()), ['hgroup 8', 'tbody 8']);

  await calendar().getByRole('button', { name: 'Today' }).click();
  assert.equal(await heading.textContent(), now);
  assert.deepEqual(await started(calendar()), ['hgroup -8', 'tbody -8']);

  await calendar().getByRole('button', { name: 'Previous month' }).click();
  assert.deepEqual(await started(calendar()), ['hgroup -8', 'tbody -8']);
  await calendar().getByRole('button', { name: 'Today' }).click();
  await started(calendar());
});

test('in Persian the months slide the other way', async () => {
  await page.evaluate(async () => {
    const { settings } = await chrome.storage.local.get('settings');
    await chrome.storage.local.set({ settings: { ...(settings as object), language: 'fa' } });
  });
  await calendar().getByRole('button', { name: 'ماه بعد' }).waitFor();
  await record(calendar());
  await calendar().getByRole('button', { name: 'ماه بعد' }).click();
  // A later month is to the left in a right-to-left line.
  assert.deepEqual(await started(calendar()), ['hgroup -8', 'tbody -8']);
  await calendar().getByRole('button', { name: 'امروز' }).click();
  await page.evaluate(async () => {
    const { settings } = await chrome.storage.local.get('settings');
    await chrome.storage.local.set({ settings: { ...(settings as object), language: 'en' } });
  });
  await calendar().getByRole('button', { name: 'Next month' }).waitFor();
});

test('the mark slides to the mode the user picks, and the time fades in', async () => {
  await record(focus());
  const modes = focus().locator('.modes');
  const mark = () =>
    modes.evaluate((element) => [
      element.style.getPropertyValue('--mark-start'),
      element.style.getPropertyValue('--mark-end'),
    ]);
  const covers = async (name: string) => {
    const button = focus().getByRole('button', { name, exact: true });
    const [start, end] = await mark();
    const { offsetLeft, offsetWidth, width } = await button.evaluate((element: HTMLElement) => ({
      offsetLeft: element.offsetLeft,
      offsetWidth: element.offsetWidth,
      width: element.parentElement!.clientWidth,
    }));
    assert.equal(start, `${offsetLeft - 2}px`);
    assert.equal(end, `${width - offsetLeft - offsetWidth - 2}px`);
  };
  await covers('Focus');

  await focus().getByRole('button', { name: 'Short break' }).click();
  assert.equal(await modes.getAttribute('data-moving'), '');
  await covers('Short break');
  assert.deepEqual(await started(focus()), ['div']);
  const transition = await modes.evaluate(
    (element) => getComputedStyle(element, '::before').transitionProperty,
  );
  assert.equal(transition, 'clip-path');
  // Once there, the mark stops moving, so a change that comes by itself does not slide.
  await modes.and(focus().locator(':not([data-moving])')).waitFor();

  await page.emulateMedia({ reducedMotion: 'reduce' });
  await focus().getByRole('button', { name: 'Long break' }).click();
  await covers('Long break');
  assert.equal(await modes.getAttribute('data-moving'), null);
  assert.deepEqual(await started(focus()), []);
  await page.emulateMedia({ reducedMotion: 'no-preference' });
});

test('Reset fades the time into the full length', async () => {
  await record(focus());
  await focus().getByRole('button', { name: 'Start' }).click();
  await focus().getByRole('timer').getByText(':5', { exact: false }).waitFor();
  await started(focus());
  await focus().getByRole('button', { name: 'Reset' }).click();
  assert.deepEqual(await started(focus()), ['div']);
  // At the full length already, nothing changes, so nothing moves.
  await focus().getByRole('button', { name: 'Reset' }).click();
  assert.deepEqual(await started(focus()), []);
});

/** Records the page's own animations: the element, its key, and how it starts. */
async function recordPage() {
  await page.evaluate(() => {
    const started: string[] = [];
    Object.assign(window, { started });
    const animate = Element.prototype.animate;
    Element.prototype.animate = function (keyframes, options) {
      const element = this as HTMLElement;
      const first = (Array.isArray(keyframes) ? keyframes[0] : undefined) as Keyframe | undefined;
      const key = element.dataset.key ?? element.dataset.widget ?? '';
      const how = String(first?.transform ?? '').split('(')[0] || 'fade';
      started.push(`${element.tagName.toLowerCase()} ${key} ${how}`);
      return animate.call(this, keyframes, options);
    };
  });
}
const startedOnPage = () =>
  page.evaluate(() => (window as unknown as { started: string[] }).started.splice(0));

test('in the settings, the mark of a choice slides to the one chosen', async () => {
  await page.getByRole('button', { name: 'Settings', exact: true }).click();
  const row = page.locator('.choice', { has: page.getByRole('radio', { name: 'Dark' }) });
  await row.getByRole('radio', { name: 'Dark' }).click();
  assert.equal(await row.getAttribute('data-moving'), '');
  // The mark covers the chosen option, the third of three.
  const [left, right, width] = await row.evaluate((element) => [
    parseFloat(element.style.getPropertyValue('--mark-left')),
    parseFloat(element.style.getPropertyValue('--mark-right')),
    element.querySelector<HTMLElement>(':checked + span')!.offsetWidth,
  ]);
  assert.ok(Math.abs(left - 2 * width) < 2 && Math.abs(right) < 1, `${left} ${right} ${width}`);
  // Once there, the mark stops moving, so a choice from another tab shows at once.
  await row.and(page.locator(':not([data-moving])')).waitFor();
  await row.getByRole('radio', { name: 'System' }).click();
});

test('plugins that come and go fade, and the others slide to their new places', async () => {
  await page.getByRole('tab', { name: 'Plugins', exact: true }).click();
  await recordPage();
  await page.getByRole('button', { name: 'Add Clock' }).click();
  await page.getByRole('button', { name: 'Add plugin' }).click();
  await page.getByRole('switch', { name: 'Turn on Clock' }).waitFor();
  assert.ok((await startedOnPage()).includes('li clock translateY'), 'the new plugin fades in');

  // Turned off, its widget fades out.
  await page.getByRole('switch', { name: 'Turn on Clock' }).uncheck();
  await page.locator('.widget[data-widget=clock]').waitFor({ state: 'detached' });
  assert.ok((await startedOnPage()).includes('div clock fade'), 'the widget fades out');

  // Removed, the widget fades out and the plugins after it move up.
  await page.getByLabel('Options for Calendar').click();
  await page.getByRole('button', { name: 'Remove Calendar' }).click();
  await page.getByRole('button', { name: 'Remove and delete its data' }).click();
  await page.locator('.widget[data-widget=calendar]').waitFor({ state: 'detached' });
  const moved = await startedOnPage();
  assert.ok(moved.includes('div calendar fade'), moved.join(', '));
  assert.ok(moved.includes('li focus-timer translate'), moved.join(', '));

  // With reduced motion, nothing of this moves.
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.getByRole('switch', { name: 'Turn on Clock' }).check();
  await page.locator('.widget.is-visible[data-widget=clock]').waitFor();
  await page.getByRole('switch', { name: 'Turn on Clock' }).uncheck();
  await page.locator('.widget[data-widget=clock]').waitFor({ state: 'detached' });
  assert.deepEqual(await startedOnPage(), []);
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await page.keyboard.press('Escape');
});
