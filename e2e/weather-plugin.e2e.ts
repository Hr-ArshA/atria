/**
 * The Weather plugin against a stand-in for the weather service: the permission review, finding a
 * city, the weather shown at once from what was stored, at most one request in 30 minutes, the unit,
 * and what it says when it cannot update.
 */
import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { after, before, test } from 'node:test';
import type { BrowserContext, Page, Route } from 'playwright-core';
import { launchWithExtension } from './chromium.ts';

const { SCREENSHOTS } = process.env;
let context: BrowserContext;
let profile: string;
let page: Page;
const errors: string[] = [];
const asked: URL[] = [];
let serviceDown = false;

const CITIES = {
  results: [
    {
      name: 'Tehran',
      admin1: 'Tehran Province',
      country: 'Iran',
      latitude: 35.69,
      longitude: 51.42,
    },
    { name: 'Tehran', admin1: 'Kerman', country: 'Iran', latitude: 29.0, longitude: 57.3 },
  ],
};
const forecast = (unit: string) => ({
  current: { temperature_2m: unit === 'fahrenheit' ? 44.8 : 7.1, weather_code: 2, is_day: 1 },
  daily: {
    time: ['2026-12-22', '2026-12-23', '2026-12-24', '2026-12-25', '2026-12-26'],
    weather_code: [2, 45, 61, 0, 73],
    temperature_2m_max: [9, 8, 10, 12, 4],
    temperature_2m_min: [1, 0, 2, 3, -2],
  },
});

async function service(route: Route) {
  const url = new URL(route.request().url());
  asked.push(url);
  if (serviceDown) return route.fulfill({ status: 503, body: 'Unavailable' });
  const body = url.hostname.startsWith('geocoding')
    ? url.searchParams.get('name')!.toLowerCase().startsWith('teh')
      ? CITIES
      : { generationtime_ms: 0.3 }
    : forecast(url.searchParams.get('temperature_unit')!);
  await route.fulfill({
    contentType: 'application/json',
    headers: { 'access-control-allow-origin': '*' },
    body: JSON.stringify(body),
  });
}

const forecasts = () => asked.filter((url) => url.hostname === 'api.open-meteo.com');
const weather = () => page.frameLocator('iframe[data-plugin=weather]');

before(async () => {
  profile = await mkdtemp(join(tmpdir(), 'atria-weather-'));
  context = await launchWithExtension(profile, resolve('dist/e2e'), {
    viewport: { width: 1200, height: 800 },
    colorScheme: 'light',
  });
  // Nothing reaches the real service.
  await context.route(/^https:\/\/(api|geocoding-api)\.open-meteo\.com\//, service);
  page = await context.newPage();
  page.on('pageerror', (error) => errors.push(String(error)));
  await page.goto('chrome://newtab/');
  await page.waitForSelector('.background');
});

after(async () => {
  await context?.close();
  await rm(profile, { recursive: true, force: true });
  assert.deepEqual(errors, []);
});

test('adding it shows the two hosts it contacts and that it opens links', async () => {
  await page.getByRole('button', { name: 'Settings', exact: true }).click();
  await page.getByRole('tab', { name: 'Plugins', exact: true }).click();
  await page.getByRole('button', { name: 'Add Weather' }).click();
  const review = page.locator('dialog.panel');
  for (const host of ['api.open-meteo.com', 'geocoding-api.open-meteo.com'])
    await review.getByText(host).first().waitFor();
  if (SCREENSHOTS) await page.screenshot({ path: join(SCREENSHOTS, 'weather-review.png') });
  await page.getByRole('button', { name: 'Add plugin' }).click();
  await page.getByRole('switch', { name: 'Turn on Weather' }).waitFor();
  await page.keyboard.press('Escape');
  await page.locator('dialog.panel').waitFor({ state: 'detached' });
  assert.equal(asked.length, 0, 'nothing is asked before a city is chosen');
});

test('a city is found by name and its weather shown', async () => {
  const search = weather().getByRole('searchbox', { name: 'Find a city' });
  await search.fill('Atlantis');
  await weather().getByText('No city found with that name').waitFor();
  await search.fill('Teh');
  await weather().getByText('2 cities found').waitFor();
  // Two of one name are told apart by where they are.
  await weather().getByRole('button', { name: 'Tehran Kerman, Iran' }).waitFor();
  await weather().getByRole('button', { name: 'Tehran Tehran Province, Iran' }).click();
  await weather().getByText('7°', { exact: true }).waitFor();
  await weather().getByText('Partly cloudy').waitFor();
  assert.equal(
    await weather().getByRole('list', { name: 'Next days' }).getByRole('listitem').count(),
    4,
  );
  await weather()
    .getByText(/^Updated /)
    .waitFor();
  await weather().getByRole('button', { name: 'Weather data by Open-Meteo.com' }).waitFor();
  assert.equal(forecasts().length, 1);
  assert.equal(asked.at(-1)!.searchParams.get('latitude'), '35.69');
  if (SCREENSHOTS) await page.screenshot({ path: join(SCREENSHOTS, 'weather.png') });
});

test('a new tab shows the stored weather at once, without asking again', async () => {
  await page.reload();
  await weather().getByText('7°', { exact: true }).waitFor();
  await page.waitForTimeout(500);
  assert.equal(forecasts().length, 1, 'still one request within 30 minutes');
});

test('another unit is fetched anew', async () => {
  await page.getByRole('button', { name: 'Settings', exact: true }).click();
  await page.getByRole('tab', { name: 'Plugins', exact: true }).click();
  await page.getByLabel('Options for Weather').click();
  await page.getByLabel('Temperature').selectOption('fahrenheit');
  await weather().getByText('45°', { exact: true }).waitFor();
  assert.equal(forecasts().at(-1)!.searchParams.get('temperature_unit'), 'fahrenheit');
  await page.getByLabel('Show the next days').uncheck();
  await weather().getByRole('list', { name: 'Next days' }).waitFor({ state: 'hidden' });
  await page.getByLabel('Show the next days').check();
  await page.getByLabel('Temperature').selectOption('celsius');
  await weather().getByText('7°', { exact: true }).waitFor();
  await page.keyboard.press('Escape');
  await page.locator('dialog.panel').waitFor({ state: 'detached' });
});

test('when it cannot update, the last weather stays with its time and says so', async () => {
  // Stored an hour ago, and the service is down.
  await page.evaluate(async () => {
    const key = 'plugin-data:weather';
    const data = (await chrome.storage.local.get(key))[key] as { weather: { at: number } };
    data.weather.at -= 60 * 60_000;
    await chrome.storage.local.set({ [key]: data });
  });
  serviceDown = true;
  await page.reload();
  await weather().getByText('7°', { exact: true }).waitFor();
  await weather()
    .getByText(/^Could not update\. From /)
    .waitFor();
  serviceDown = false;
});

test('the city can be changed, and the change cancelled with Escape', async () => {
  await weather().getByRole('button', { name: 'Change city' }).click();
  const search = weather().getByRole('searchbox', { name: 'Find a city' });
  await search.waitFor();
  assert.ok(await search.evaluate((input) => input === document.activeElement));
  await page.keyboard.press('Escape');
  await weather().getByText('7°', { exact: true }).waitFor();
  assert.ok(
    await weather()
      .getByRole('button', { name: 'Change city' })
      .evaluate((button) => button === document.activeElement),
    'the focus goes back to Change city',
  );
});

test('the search and the weather fade in when the user switches, results from above', async () => {
  // Records each animation in the widget: the class of what moves, and where it comes from.
  await weather()
    .locator('html')
    .evaluate(() => {
      const started: string[] = [];
      Object.assign(window, { started });
      const animate = Element.prototype.animate;
      Element.prototype.animate = function (keyframes, options) {
        const first = (Array.isArray(keyframes) ? keyframes[0] : undefined) as Keyframe | undefined;
        started.push(`${this.tagName.toLowerCase()}.${this.className} ${first?.transform ?? ''}`);
        return animate.call(this, keyframes, options);
      };
    });
  const started = () =>
    weather()
      .locator('html')
      .evaluate(() => (window as unknown as { started: string[] }).started.splice(0));

  await weather().getByRole('button', { name: 'Change city' }).click();
  const search = weather().getByRole('searchbox', { name: 'Find a city' });
  await search.fill('Teh');
  await weather().getByText('2 cities found').waitFor();
  assert.deepEqual(
    (await started()).map((each) => each.trim()),
    ['section.search', 'ul. translateY(-6px)'],
  );
  await page.keyboard.press('Escape');
  await weather().getByText('7°', { exact: true }).waitFor();
  assert.deepEqual(
    (await started()).map((each) => each.trim()),
    ['section.weather'],
  );

  await page.emulateMedia({ reducedMotion: 'reduce' });
  await weather().getByRole('button', { name: 'Change city' }).click();
  await page.keyboard.press('Escape');
  await weather().getByText('7°', { exact: true }).waitFor();
  assert.deepEqual(await started(), []);
  await page.emulateMedia({ reducedMotion: 'no-preference' });
});
