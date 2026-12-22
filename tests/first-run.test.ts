import assert from 'node:assert/strict';
import { beforeEach, test } from 'node:test';
import { stored } from './fake-chrome.ts';
import { markFirstRun } from '../src/core/first-run.ts';
import { normalizeSettings } from '../src/core/settings.ts';

beforeEach(() => stored.clear());

test('a new install asks for the welcome once, for every tab', async () => {
  assert.equal(await markFirstRun(), true);
  assert.equal(normalizeSettings(stored.get('settings')).welcome, true);
  // What is new is for updates: a new install has seen this version.
  assert.equal(normalizeSettings(stored.get('settings')).seenVersion, '0.4.0');
  // A second tab finds the setting and leaves it to the first.
  assert.equal(await markFirstRun(), false);
});

test('an update or a restore, which always has something stored, gets no welcome', async () => {
  for (const [key, value] of [
    ['settings', { theme: 'dark' }],
    ['plugins', []],
    ['plugin-data:quick-notes', { note: 'hi' }],
  ] as const) {
    stored.clear();
    stored.set(key, value);
    assert.equal(await markFirstRun(), false, key);
    assert.equal(normalizeSettings(stored.get('settings')).welcome, false, key);
  }
});

test('settings from before the welcome existed do not show it', () => {
  assert.equal(normalizeSettings({ theme: 'dark' }).welcome, false);
  assert.equal(normalizeSettings({ welcome: 'yes' }).welcome, false);
  assert.equal(normalizeSettings({ welcome: true }).welcome, true);
});
