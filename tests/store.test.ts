import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

for (const target of ['chromium', 'firefox']) {
  test(`the ${target} store edition has no outside code and no site access`, () => {
    execFileSync(process.execPath, ['scripts/build.mjs', `--target=${target}`, '--store'], {
      stdio: 'ignore',
    });
    const read = (file: string) => readFileSync(`dist/${target}-store/${file}`, 'utf8');

    const manifest = JSON.parse(read('manifest.json'));
    assert.deepEqual(manifest.permissions, ['storage', 'search']);
    assert.deepEqual(manifest.optional_permissions, ['bookmarks']);
    assert.ok(!('optional_host_permissions' in manifest || 'host_permissions' in manifest));
    assert.match(manifest.content_security_policy.extension_pages, /connect-src 'self';/);

    const page = read('newtab.js');
    assert.match(page, /default search engine/);
    for (const leftover of [
      'webkitdirectory',
      'localhost:4321',
      'Custom search',
      'STORE_EDITION',
    ]) {
      assert.ok(!page.includes(leftover), leftover);
    }

    // The plugins are part of the sandbox, so it needs neither blob: scripts nor import().
    const sandbox = read('sandbox.js');
    assert.doesNotMatch(sandbox, /\bimport\(|createObjectURL/);
    assert.match(sandbox, /Quick notes|textarea/);
    const policy = manifest.content_security_policy.sandbox;
    assert.match(policy, /script-src 'self';/);
    assert.ok(read('sandbox.html').includes(policy.replace(/^sandbox [^;]+; /, '')));
  });
}
