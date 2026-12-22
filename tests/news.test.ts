import assert from 'node:assert/strict';
import { test } from 'node:test';
import { LOCALES } from '../src/locales/index.ts';
import { compareVersions, NEWS_VERSIONS, newsFor, newsKey } from '../src/core/news.ts';
import { normalizeSettings } from '../src/core/settings.ts';

const VERSIONS = ['0.4.0', '0.5.0', '0.7.0'];

test('versions compare by number, not by text', () => {
  assert.ok(compareVersions('0.10.0', '0.9.3') > 0);
  assert.ok(compareVersions('0.4.0', '0.4.1') < 0);
  assert.equal(compareVersions('1.2.3', '1.2.3'), 0);
});

test('an update shows the newest notes it has not seen, once', () => {
  assert.equal(newsFor('0.3.2', '0.4.0', VERSIONS), '0.4.0');
  assert.equal(newsFor('0.4.0', '0.4.0', VERSIONS), null, 'closed, or a new install');
  assert.equal(newsFor('0.4.0', '0.5.1', VERSIONS), '0.5.0', 'a patch after notes');
  assert.equal(newsFor('0.4.0', '0.6.0', VERSIONS), '0.5.0', 'skipped a release');
});

test('a patch release without notes shows nothing, and later notes are not shown early', () => {
  assert.equal(newsFor('0.4.0', '0.4.1', VERSIONS), null);
  assert.equal(newsFor('0.3.2', '0.3.3', VERSIONS), null);
});

test('an update from before versions were stored shows only the newest notes', () => {
  assert.equal(newsFor('', '0.7.0', VERSIONS), '0.7.0');
  assert.equal(normalizeSettings({ theme: 'dark' }).seenVersion, '');
  assert.equal(normalizeSettings({ seenVersion: 'latest' }).seenVersion, '');
  assert.equal(normalizeSettings({ seenVersion: '0.4.0' }).seenVersion, '0.4.0');
});

test('the notes are short, and the ones in English are the ones that count', () => {
  assert.ok(NEWS_VERSIONS.includes('0.4.0'));
  for (const version of NEWS_VERSIONS) {
    const items = LOCALES.en[newsKey(version)].split('\n');
    assert.ok(items.length >= 1 && items.length <= 5, `${version}: one to five items`);
    for (const item of items) assert.ok(item.length <= 120, `${version}: "${item}" is short`);
  }
});
