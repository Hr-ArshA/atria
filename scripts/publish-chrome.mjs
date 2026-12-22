// Uploads a new version of Atria to the Chrome Web Store and submits it for review. The item itself
// must already exist there, with its store listing and privacy tabs filled in.
//   node scripts/publish-chrome.mjs <package.zip>
// Signs in as a service account: CWS_SERVICE_ACCOUNT holds its JSON key, and its email is added under
// Account in the Developer Dashboard. CWS_PUBLISHER_ID and CWS_ITEM_ID name the item.
// API (v2): https://developer.chrome.com/docs/webstore/api
// Sign-in: https://developers.google.com/identity/protocols/oauth2/service-account#httprest
import { createSign } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { setTimeout as sleep } from 'node:timers/promises';

const SCOPE = 'https://www.googleapis.com/auth/chromewebstore';

const {
  CWS_SERVICE_ACCOUNT: account,
  CWS_PUBLISHER_ID: publisher,
  CWS_ITEM_ID: item,
  CWS_URL: server = 'https://chromewebstore.googleapis.com',
  CWS_TOKEN_URL: tokenUrl = 'https://oauth2.googleapis.com/token',
  CWS_POLL_MS: pollMs = '5000',
} = process.env;
const [packagePath] = process.argv.slice(2);
if (!account || !publisher || !item) {
  throw new Error('Set CWS_SERVICE_ACCOUNT, CWS_PUBLISHER_ID and CWS_ITEM_ID.');
}
if (!packagePath) throw new Error('Pass the package.');

/** Exchanges a signed assertion for an access token, valid for an hour: longer than one run. */
async function accessToken() {
  /** @type {{ client_email?: string, private_key?: string, private_key_id?: string }} */
  let key;
  try {
    key = JSON.parse(/** @type {string} */ (account));
  } catch {
    throw new Error('CWS_SERVICE_ACCOUNT is not the JSON key of a service account.');
  }
  if (!key.client_email || !key.private_key) {
    throw new Error('CWS_SERVICE_ACCOUNT has no client_email or private_key.');
  }
  const encode = (/** @type {object} */ part) =>
    Buffer.from(JSON.stringify(part)).toString('base64url');
  const now = Math.floor(Date.now() / 1000);
  const header = {
    alg: 'RS256',
    typ: 'JWT',
    ...(key.private_key_id && { kid: key.private_key_id }),
  };
  const claims = { iss: key.client_email, scope: SCOPE, aud: tokenUrl, iat: now, exp: now + 3600 };
  const content = `${encode(header)}.${encode(claims)}`;
  const signature = createSign('RSA-SHA256').update(content).sign(key.private_key, 'base64url');
  const response = await fetch(tokenUrl, {
    method: 'POST',
    headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer',
      assertion: `${content}.${signature}`,
    }),
    signal: AbortSignal.timeout(60_000),
  });
  const body = await response.text();
  if (!response.ok)
    throw new Error(`Signing in answered ${response.status}: ${body.slice(0, 2000)}`);
  return /** @type {string} */ (JSON.parse(body).access_token);
}

const token = await accessToken();
const name = `publishers/${publisher}/items/${item}`;

/** @param {string} path @param {RequestInit} [options] @returns {Promise<any>} */
async function call(path, options = {}) {
  const response = await fetch(`${server}${path}`, {
    ...options,
    headers: { ...options.headers, authorization: `Bearer ${token}` },
    signal: AbortSignal.timeout(300_000),
  });
  const body = await response.text();
  if (!response.ok) throw new Error(`${path} answered ${response.status}: ${body.slice(0, 2000)}`);
  return body ? JSON.parse(body) : {};
}

const status = () => call(`/v2/${name}:fetchStatus`);
/** @param {any} revision @returns {string[]} */
const versionsOf = (revision) =>
  (revision?.distributionChannels ?? []).map((/** @type {any} */ channel) => channel.crxVersion);

const { version } = JSON.parse(await readFile('package.json', 'utf8'));
const before = await status();
for (const [revision, where] of [
  [before.submittedItemRevisionStatus, 'is waiting for review or was reviewed'],
  [before.publishedItemRevisionStatus, 'is published'],
]) {
  if (versionsOf(revision).includes(version)) {
    console.log(`Version ${version} ${where} already (${revision.state}).`);
    process.exit(0);
  }
}

const upload = await call(`/upload/v2/${name}:upload`, {
  method: 'POST',
  body: await readFile(packagePath),
});
// An upload that finished at once may name only the version it found.
let state = upload.uploadState ?? (upload.crxVersion ? 'SUCCEEDED' : undefined);
for (let tries = 0; state === 'IN_PROGRESS'; tries++) {
  if (tries === 120) throw new Error('Google did not finish checking the package in time.');
  await sleep(Number(pollMs));
  state = (await status()).lastAsyncUploadState;
}
if (state !== 'SUCCEEDED') {
  throw new Error(`Google did not accept the package (${state}): ${JSON.stringify(upload)}`);
}
if (upload.crxVersion && upload.crxVersion !== version) {
  throw new Error(`The package is version ${upload.crxVersion}, not ${version}.`);
}

const published = await call(`/v2/${name}:publish`, {
  method: 'POST',
  headers: { 'content-type': 'application/json' },
  body: JSON.stringify({ publishType: 'DEFAULT_PUBLISH' }),
});
if (published.state === 'REJECTED' || published.state === 'CANCELLED') {
  throw new Error(`The submission was ${published.state}: ${JSON.stringify(published)}`);
}
for (const warning of published.warningInfo?.warnings ?? []) {
  console.log(`Warning: ${warning.reason}: ${warning.description}`);
}
console.log(
  `Submitted ${version} (${published.state}). Follow its review at https://chrome.google.com/webstore/devconsole`,
);
