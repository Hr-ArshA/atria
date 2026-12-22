import assert from 'node:assert/strict';
import { test } from 'node:test';
import { dataSize, formatSize, fullnessOf, measure, STORAGE_LIMIT } from '../src/core/usage.ts';

test('a plugin is measured the way its limit is checked', () => {
  const data = { note: 'Water the plants', list: [1, 2, 3] };
  assert.equal(dataSize(data), JSON.stringify(data).length);
  assert.equal(dataSize(undefined), 0);
});

test('each stored value counts toward one of the parts, key included', () => {
  const values = {
    settings: { theme: 'dark' },
    plugins: [],
    'plugin-config:clock': { showSeconds: true },
    'plugin-network:weather': {},
    'plugin-code:clock': 'export default {}',
    'plugin-data:quick-notes': { note: 'hello' },
  };
  const size = (key: keyof typeof values) => key.length + JSON.stringify(values[key]).length;
  const usage = measure(values, 5000);
  assert.equal(
    usage.settings,
    size('settings') +
      size('plugins') +
      size('plugin-config:clock') +
      size('plugin-network:weather'),
  );
  assert.equal(usage.code, size('plugin-code:clock'));
  assert.equal(usage.data, size('plugin-data:quick-notes'));
  assert.equal(usage.stored, usage.settings + usage.code + usage.data);
  assert.equal(usage.image, 5000);
});

test('storage is nearly full from 80% and full when the next save will not fit', () => {
  assert.equal(fullnessOf(0), 'fine');
  assert.equal(fullnessOf(STORAGE_LIMIT * 0.8 - 1), 'fine');
  assert.equal(fullnessOf(STORAGE_LIMIT * 0.8), 'nearly');
  assert.equal(fullnessOf(STORAGE_LIMIT - 2048), 'nearly');
  assert.equal(fullnessOf(STORAGE_LIMIT - 100), 'full');
  assert.equal(fullnessOf(9_000_000, 10_485_760), 'nearly');
});

test('sizes are whole kilobytes, rounded up, and megabytes with one decimal', () => {
  assert.equal(formatSize(0), '0 kB');
  assert.equal(formatSize(1), '1 kB');
  assert.equal(formatSize(120 * 1024), '120 kB');
  assert.equal(formatSize(999 * 1024), '999 kB');
  assert.equal(formatSize(STORAGE_LIMIT - 100), '1 MB');
  assert.equal(formatSize(STORAGE_LIMIT), '1 MB');
  assert.equal(formatSize(2.5 * 1024 * 1024), '2.5 MB');
});
