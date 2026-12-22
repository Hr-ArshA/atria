import assert from 'node:assert/strict';
import { createVerify, generateKeyPairSync } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { test } from 'node:test';
import { listen, run } from './stand-in.ts';

const { version } = JSON.parse(readFileSync('package.json', 'utf8'));
const { publicKey, privateKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });
const ACCOUNT = JSON.stringify({
  type: 'service_account',
  client_email: 'atria@example.iam.gserviceaccount.com',
  private_key: privateKey.export({ type: 'pkcs8', format: 'pem' }),
  private_key_id: 'key-1',
});
const ITEM = '/publishers/p1/items/i1';

/** Runs the script against a stand-in for Google's sign-in and the Chrome Web Store. */
async function publish({
  account = ACCOUNT,
  submitted,
  upload = { uploadState: 'SUCCEEDED', crxVersion: version },
  later = 'SUCCEEDED',
  state = 'PENDING_REVIEW',
}: {
  account?: string;
  submitted?: string;
  upload?: object;
  later?: string;
  state?: string;
} = {}) {
  const requests: string[] = [];
  let polls = 0;
  let uploaded = Buffer.alloc(0);
  let published = '';
  let port = 0;
  const server = createServer(async (request, response) => {
    const chunks: Buffer[] = [];
    for await (const chunk of request) chunks.push(chunk);
    const body = Buffer.concat(chunks);
    const path = request.url ?? '';
    requests.push(`${request.method} ${path}`);
    const answer = (status: number, content: object) => {
      response.statusCode = status;
      response.end(JSON.stringify(content));
    };

    if (path === '/token') {
      const form = new URLSearchParams(body.toString());
      const [head = '', claims = '', signature = ''] = (form.get('assertion') ?? '').split('.');
      const header = JSON.parse(Buffer.from(head, 'base64url').toString());
      const payload = JSON.parse(Buffer.from(claims, 'base64url').toString());
      const now = Math.floor(Date.now() / 1000);
      const valid =
        form.get('grant_type') === 'urn:ietf:params:oauth:grant-type:jwt-bearer' &&
        header.alg === 'RS256' &&
        header.kid === 'key-1' &&
        createVerify('RSA-SHA256')
          .update(`${head}.${claims}`)
          .verify(publicKey, signature, 'base64url') &&
        payload.iss === 'atria@example.iam.gserviceaccount.com' &&
        payload.scope === 'https://www.googleapis.com/auth/chromewebstore' &&
        payload.aud === `http://127.0.0.1:${port}/token` &&
        Math.abs(now - payload.iat) <= 10 &&
        payload.exp - payload.iat === 3600;
      return valid
        ? answer(200, { access_token: 'token-1' })
        : answer(400, { error: 'invalid_grant' });
    }
    if (request.headers.authorization !== 'Bearer token-1') return answer(401, {});
    if (path === `/v2${ITEM}:fetchStatus`) {
      if (requests.some((each) => each.includes(':upload'))) {
        polls++;
        return answer(200, { lastAsyncUploadState: polls > 1 ? later : 'IN_PROGRESS' });
      }
      return answer(200, {
        publishedItemRevisionStatus: {
          state: 'PUBLISHED',
          distributionChannels: [{ crxVersion: '0.0.1', deployPercentage: 100 }],
        },
        ...(submitted && {
          submittedItemRevisionStatus: {
            state: 'PENDING_REVIEW',
            distributionChannels: [{ crxVersion: submitted }],
          },
        }),
      });
    }
    if (path === `/upload/v2${ITEM}:upload`) {
      uploaded = body;
      return answer(200, { name: ITEM.slice(1), itemId: 'i1', ...upload });
    }
    if (path === `/v2${ITEM}:publish`) {
      published = body.toString();
      return answer(200, {
        state,
        warningInfo: { warnings: [{ reason: 'SLOW', description: 'Reviews take longer.' }] },
      });
    }
    return answer(404, {});
  });
  port = await listen(server);

  const result = await run(['scripts/publish-chrome.mjs', 'LICENSE'], {
    CWS_SERVICE_ACCOUNT: account,
    CWS_PUBLISHER_ID: 'p1',
    CWS_ITEM_ID: 'i1',
    CWS_URL: `http://127.0.0.1:${port}`,
    CWS_TOKEN_URL: `http://127.0.0.1:${port}/token`,
    CWS_POLL_MS: '1',
  });
  server.close();
  return { ...result, requests, uploaded, published };
}

test('signs in as the service account, uploads the package and submits it', async () => {
  const { failed, output, requests, uploaded, published } = await publish();
  assert.ok(!failed, output);
  assert.deepEqual(requests, [
    'POST /token',
    `GET /v2${ITEM}:fetchStatus`,
    `POST /upload/v2${ITEM}:upload`,
    `POST /v2${ITEM}:publish`,
  ]);
  assert.deepEqual(uploaded, readFileSync('LICENSE'));
  assert.deepEqual(JSON.parse(published), { publishType: 'DEFAULT_PUBLISH' });
  assert.match(output, /Warning: SLOW/);
  assert.match(output, new RegExp(`Submitted ${version} \\(PENDING_REVIEW\\)`));
});

test('waits while Google checks the package', async () => {
  const { failed, output, requests } = await publish({ upload: { uploadState: 'IN_PROGRESS' } });
  assert.ok(!failed, output);
  assert.equal(requests.filter((each) => each.endsWith(':fetchStatus')).length, 3);
  assert.equal(requests.at(-1), `POST /v2${ITEM}:publish`);
});

test('stops when Google rejects the package', async () => {
  const { failed, output, requests } = await publish({
    upload: { uploadState: 'IN_PROGRESS' },
    later: 'FAILED',
  });
  assert.ok(failed);
  assert.match(output, /did not accept the package \(FAILED\)/);
  assert.ok(!requests.some((each) => each.endsWith(':publish')));
});

test('stops when the uploaded package has another version', async () => {
  const { failed, output, requests } = await publish({
    upload: { uploadState: 'SUCCEEDED', crxVersion: '9.9.9' },
  });
  assert.ok(failed);
  assert.match(output, /package is version 9\.9\.9, not /);
  assert.ok(!requests.some((each) => each.endsWith(':publish')));
});

test('a rerun leaves a version that is already waiting for review alone', async () => {
  const { failed, output, requests } = await publish({ submitted: version });
  assert.ok(!failed, output);
  assert.deepEqual(requests, ['POST /token', `GET /v2${ITEM}:fetchStatus`]);
  assert.match(output, /already/);
});

test('reports a rejected submission', async () => {
  const { failed, output } = await publish({ state: 'REJECTED' });
  assert.ok(failed);
  assert.match(output, /submission was REJECTED/);
});

test('names what is wrong with the key before sending anything', async () => {
  const { failed, output, requests } = await publish({ account: '{"client_email": "a@b"}' });
  assert.ok(failed);
  assert.match(output, /no client_email or private_key/);
  assert.deepEqual(requests, []);
});
