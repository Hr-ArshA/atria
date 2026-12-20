import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { createHmac } from 'node:crypto';
import { once } from 'node:events';
import { readFileSync } from 'node:fs';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { test } from 'node:test';

const { version } = JSON.parse(readFileSync('package.json', 'utf8'));

/** Runs the script against a stand-in for addons.mozilla.org. */
async function publish({ exists = false, valid = true }) {
  const requests: string[] = [];
  const bodies: string[] = [];
  let polls = 0;
  const server = createServer(async (request, response) => {
    const chunks: Buffer[] = [];
    for await (const chunk of request) chunks.push(chunk);
    const [scheme, jwt = ''] = (request.headers.authorization ?? '').split(' ');
    const [head, claims, signature] = jwt.split('.');
    const expected = createHmac('sha256', 'secret').update(`${head}.${claims}`).digest('base64url');
    const path = (request.url ?? '').replace('/api/v5/addons/', '');
    requests.push(`${request.method} ${path}`);
    bodies.push(Buffer.concat(chunks).toString('latin1'));

    const answer = (status: number, body: object) => {
      response.statusCode = status;
      response.end(JSON.stringify(body));
    };
    if (scheme !== 'JWT' || signature !== expected) return answer(401, {});
    if (path.endsWith(`/versions/v${version}/`)) return answer(exists ? 200 : 404, {});
    if (path === 'upload/') return answer(201, { uuid: 'u1', processed: false });
    if (path === 'upload/u1/') {
      const processed = ++polls > 1;
      return answer(200, { uuid: 'u1', processed, valid, version, validation: { errors: 1 } });
    }
    return answer(request.method === 'POST' ? 201 : 200, { id: 7 });
  });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const { port } = server.address() as AddressInfo;

  const result = await new Promise<{ failed: boolean; output: string }>((done) =>
    execFile(
      process.execPath,
      ['scripts/publish-firefox.mjs', 'LICENSE', 'README.md'],
      {
        env: {
          AMO_JWT_ISSUER: 'user:1:2',
          AMO_JWT_SECRET: 'secret',
          AMO_URL: `http://127.0.0.1:${port}`,
          AMO_POLL_MS: '1',
        },
      },
      (error, stdout, stderr) => done({ failed: Boolean(error), output: stdout + stderr }),
    ),
  );
  server.close();
  return { ...result, requests, bodies };
}

const addon = 'addon/atria@panahifarah.github.io/versions/';

test('submits the package with its source and notes', async () => {
  const { failed, output, requests, bodies } = await publish({});
  assert.ok(!failed, output);
  assert.deepEqual(requests, [
    `GET ${addon}v${version}/`,
    'POST upload/',
    'GET upload/u1/',
    'GET upload/u1/',
    `POST ${addon}`,
    `PATCH ${addon}7/`,
  ]);
  assert.match(bodies[1]!, /name="channel"\r\n\r\nlisted/);
  assert.match(bodies[4]!, /name="upload"\r\n\r\nu1/);
  assert.match(bodies[4]!, /name="source"; filename="README.md"/);
  assert.match(bodies[5]!, /build:store/);
});

test('does nothing when the version was already submitted', async () => {
  const { failed, requests } = await publish({ exists: true });
  assert.ok(!failed);
  assert.equal(requests.length, 1);
});

test('stops when Mozilla rejects the package', async () => {
  const { failed, output, requests } = await publish({ valid: false });
  assert.ok(failed);
  assert.match(output, /rejected the package/);
  assert.ok(!requests.includes(`POST ${addon}`));
});
