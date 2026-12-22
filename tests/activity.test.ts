import assert from 'node:assert/strict';
import { beforeEach, mock, test } from 'node:test';
import { stored } from './fake-chrome.ts';
import {
  ACTIVITY_HOSTS,
  asActivity,
  flushActivity,
  readActivity,
  recordRequest,
  summarize,
  type NetworkActivity,
} from '../src/plugins/activity.ts';
import { handleRequest } from '../src/plugins/broker.ts';
import { parseManifest } from '../src/plugins/manifest.ts';
import { install, uninstall } from '../src/plugins/registry.ts';

const NOW = Date.parse('2026-12-22T12:00:00Z');
const DAY = 24 * 60 * 60 * 1000;
const HOSTS = ['https://api.test'];

async function installNetworkPlugin(id: string) {
  const result = parseManifest({
    id,
    name: id,
    version: '1.0.0',
    apiVersion: 1,
    entry: 'main.js',
    permissions: ['network'],
    hosts: HOSTS,
  });
  assert.ok(result.ok);
  await install({ manifest: result.manifest, code: 'code' }, { type: 'folder' });
}

const net = (id: string) => ({ id, granted: { permissions: ['network' as const], hosts: HOSTS } });

function answerFrom(url: string) {
  return mock.method(globalThis, 'fetch', async () => {
    const response = new Response('ok');
    Object.defineProperty(response, 'url', { value: url });
    return response;
  });
}

beforeEach(async () => {
  await flushActivity();
  stored.clear();
  mock.restoreAll();
});

test('the broker records the host of every request, allowed or not', async () => {
  await installNetworkPlugin('weather');
  answerFrom('https://api.test/today');
  await handleRequest(net('weather'), 'network.fetch', ['https://api.test/today?city=Shiraz']);
  await handleRequest(net('weather'), 'network.fetch', ['https://api.test/week']);
  await assert.rejects(handleRequest(net('weather'), 'network.fetch', ['https://other.test/']));
  answerFrom('https://elsewhere.test/');
  await assert.rejects(handleRequest(net('weather'), 'network.fetch', ['https://api.test/x']));
  await flushActivity();

  const sites = await readActivity('weather');
  const byHost = Object.fromEntries(
    sites.map(({ host, sent, refused }) => [host, [sent, refused]]),
  );
  assert.deepEqual(byHost, {
    'api.test': [3, 0],
    'other.test': [0, 1],
    // Followed by the browser, so it was reached, but the plugin never got the answer.
    'elsewhere.test': [0, 1],
  });
  // Only hosts: no address, query or body is kept.
  assert.doesNotMatch(JSON.stringify(stored.get('plugin-network:weather')), /Shiraz|today|week/);
});

test('the record is not plugin data, and goes with the plugin', async () => {
  await installNetworkPlugin('weather');
  recordRequest('weather', new URL('https://api.test/'), 'sent');
  await flushActivity();
  assert.deepEqual(await handleRequest(net('weather'), 'storage.keys', []), []);

  await uninstall('weather');
  assert.equal(stored.has('plugin-network:weather'), false);
  // A request still waiting to be stored does not bring it back.
  recordRequest('weather', new URL('https://api.test/'), 'sent');
  await flushActivity();
  assert.equal(stored.has('plugin-network:weather'), false);
});

test('only the last seven days and the most recent hosts are kept', async () => {
  await installNetworkPlugin('weather');
  recordRequest('weather', new URL('https://old.test/'), 'sent', NOW - 7 * DAY);
  recordRequest('weather', new URL('https://api.test/'), 'sent', NOW - 6 * DAY);
  recordRequest('weather', new URL('https://api.test/'), 'sent', NOW);
  for (let index = 0; index < ACTIVITY_HOSTS + 5; index += 1) {
    recordRequest('weather', new URL(`https://h${index}.test/`), 'sent', NOW - DAY + index);
  }
  await flushActivity(NOW);

  const kept = stored.get('plugin-network:weather') as NetworkActivity;
  assert.equal(Object.keys(kept).length, ACTIVITY_HOSTS);
  assert.ok(!('old.test' in kept));
  assert.ok(!('h0.test' in kept), 'the least recently used hosts go first');
  const [first] = summarize(kept, NOW);
  assert.deepEqual(first, { host: 'api.test', sent: 2, refused: 0, last: NOW });
});

test('a damaged record is read as far as it makes sense', () => {
  assert.deepEqual(asActivity('nonsense'), {});
  assert.deepEqual(
    asActivity({
      'api.test': { last: 5, days: { '2026-12-22': { sent: 2, refused: -1 }, bad: { sent: 1 } } },
      'x.test': { days: {} },
    }),
    { 'api.test': { last: 5, days: { '2026-12-22': { sent: 2, refused: 0 } } } },
  );
});
