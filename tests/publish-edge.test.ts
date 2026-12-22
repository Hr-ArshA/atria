import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { test } from 'node:test';
import { listen, run } from './stand-in.ts';

const { version } = JSON.parse(readFileSync('package.json', 'utf8'));
const BASE = '/v1/products/p1/submissions';

/** Runs the script against a stand-in for the Edge Add-ons API. */
async function publish({
  location = 'op-1',
  upload = { status: 'Succeeded' } as object,
  submission = { status: 'Succeeded' } as object,
}: { location?: string; upload?: object; submission?: object } = {}) {
  const requests: string[] = [];
  const types: string[] = [];
  let uploaded = Buffer.alloc(0);
  let notes = '';
  let polls = 0;
  const server = createServer(async (request, response) => {
    const chunks: Buffer[] = [];
    for await (const chunk of request) chunks.push(chunk);
    const body = Buffer.concat(chunks);
    const path = request.url ?? '';
    requests.push(`${request.method} ${path}`);
    types.push(request.headers['content-type'] ?? '');
    const answer = (status: number, content?: object, headers: Record<string, string> = {}) => {
      response.writeHead(status, headers);
      response.end(content && JSON.stringify(content));
    };
    if (
      request.headers.authorization !== 'ApiKey key-1' ||
      request.headers['x-clientid'] !== 'client-1'
    ) {
      return answer(401, {});
    }
    if (request.method === 'POST' && path === `${BASE}/draft/package`) {
      uploaded = body;
      return answer(202, undefined, { location });
    }
    if (request.method === 'POST' && path === BASE) {
      notes = body.toString();
      return answer(202, undefined, { location: 'op-2' });
    }
    // Each operation answers "in progress" once before it finishes.
    if (path === `${BASE}/draft/package/operations/op-1`) {
      return answer(200, ++polls % 2 ? { status: 'InProgress' } : upload);
    }
    if (path === `${BASE}/operations/op-2`) {
      return answer(200, ++polls % 2 ? { status: 'InProgress' } : submission);
    }
    return answer(404, {});
  });
  const port = await listen(server);

  const result = await run(['scripts/publish-edge.mjs', 'LICENSE'], {
    EDGE_CLIENT_ID: 'client-1',
    EDGE_API_KEY: 'key-1',
    EDGE_PRODUCT_ID: 'p1',
    EDGE_URL: `http://127.0.0.1:${port}`,
    EDGE_POLL_MS: '1',
  });
  server.close();
  return { ...result, requests, types, uploaded, notes };
}

test('uploads the package, waits for it and submits it with notes', async () => {
  const { failed, output, requests, types, uploaded, notes } = await publish();
  assert.ok(!failed, output);
  assert.deepEqual(requests, [
    `POST ${BASE}/draft/package`,
    `GET ${BASE}/draft/package/operations/op-1`,
    `GET ${BASE}/draft/package/operations/op-1`,
    `POST ${BASE}`,
    `GET ${BASE}/operations/op-2`,
    `GET ${BASE}/operations/op-2`,
  ]);
  assert.equal(types[0], 'application/zip');
  assert.deepEqual(uploaded, readFileSync('LICENSE'));
  assert.equal(types[3], 'text/plain');
  assert.match(notes, /build:store/);
  assert.match(output, new RegExp(`Submitted ${version}`));
});

test('takes the operation id from the end of an address too', async () => {
  const { failed, output } = await publish({
    location: `https://example.com${BASE}/draft/package/operations/op-1`,
  });
  assert.ok(!failed, output);
});

test('stops when Microsoft rejects the package', async () => {
  const { failed, output, requests } = await publish({
    upload: {
      status: 'Failed',
      errorCode: 'BadPackage',
      errors: [{ message: 'manifest.json is missing' }],
    },
  });
  assert.ok(failed);
  assert.match(output, /did not accept the package: BadPackage: manifest\.json is missing/);
  assert.ok(!requests.includes(`POST ${BASE}`));
});

test('says so when a submission is already in certification', async () => {
  const { failed, output } = await publish({
    submission: { status: 'Failed', errorCode: 'InProgressSubmission' },
  });
  assert.ok(failed);
  assert.match(output, /already in certification/);
});

test('reports why a submission was not taken', async () => {
  const { failed, output } = await publish({
    submission: {
      status: 'Failed',
      errorCode: 'SubmissionValidationError',
      errors: [{ message: 'no listing' }],
    },
  });
  assert.ok(failed);
  assert.match(output, /did not take the submission: SubmissionValidationError: no listing/);
});
