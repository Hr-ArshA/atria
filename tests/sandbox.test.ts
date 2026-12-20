import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

test('the sandbox page carries the same policy as the manifest', () => {
  const manifest = JSON.parse(readFileSync('src/manifest.json', 'utf8'));
  const [sandbox, ...directives] = manifest.content_security_policy.sandbox.split('; ');
  assert.match(sandbox, /^sandbox /);
  assert.doesNotMatch(sandbox, /allow-same-origin|allow-popups|allow-top-navigation/);

  const html = readFileSync('src/sandbox/sandbox.html', 'utf8');
  assert.equal(/content="(default-src[^"]+)"/.exec(html)?.[1], directives.join('; '));
  assert.ok(html.indexOf('Content-Security-Policy') < html.indexOf('<script'));
  assert.ok(html.indexOf('Content-Security-Policy') < html.indexOf('<link'));
});
