#!/usr/bin/env node
/**
 * Proves the LiveKit dev server is usable by this repository's own SDK version.
 *
 * Voice is the one part of the run with a moving dependency outside the
 * repository, so this is checked once per phase rather than discovered inside a
 * failing emulator flow. It mints a join token the way
 * packages/server/src/routes/livekit.ts does, then makes the server accept it.
 *
 * Run:
 *   scripts/mobile/livekit-dev.sh start
 *   node scripts/mobile/livekit-check.mjs
 *
 * Reads LIVEKIT_URL, LIVEKIT_API_KEY and LIVEKIT_API_SECRET; env.sh exports all
 * three. Exits 0 on success and 1 with a named reason otherwise.
 *
 * The steps run in this order, and each failure message names its step:
 *   1. the three variables are set and LIVEKIT_URL parses as a bare origin;
 *   2. the SDK exports what the check uses;
 *   3. a join token is minted and its grants are read back;
 *   4. the server is reached and identified as LiveKit (an unauthenticated
 *      Twirp call, which only a Twirp server answers with a Twirp error);
 *   5. the API credentials are accepted (listRooms);
 *   6. the join token is accepted (/rtc/validate);
 *   7. a room round trip succeeds.
 */
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));

// Unique per process, so two checks running at once never delete each other's
// room in the middle of a round trip.
const ROOM = `backspace-mobile-run-check-${process.pid}`;
const REQUEST_TIMEOUT_SECONDS = 10;
const EXCERPT_LENGTH = 200;
// The Twirp route the SDK's RoomServiceClient posts listRooms to. The probe in
// step 4 calls it without credentials to learn whether LiveKit answers.
const LIST_ROOMS_PATH = '/twirp/livekit.RoomService/ListRooms';
// LIVEKIT_URL scheme to the scheme of the REST API on the same host.
const HTTP_SCHEME_FOR = new Map([
  ['ws:', 'http:'],
  ['wss:', 'https:'],
  ['http:', 'http:'],
  ['https:', 'https:'],
]);

function fail(message) {
  console.error(`LIVEKIT CHECK FAILED: ${message}`);
  process.exit(1);
}

// Response bodies can be whole HTML pages; a failure line carries one short,
// single-line excerpt of them.
function excerpt(text) {
  const flat = String(text).replace(/\s+/g, ' ').trim();
  if (flat.length === 0) return '(empty body)';
  return flat.length > EXCERPT_LENGTH ? `${flat.slice(0, EXCERPT_LENGTH)}...` : flat;
}

// fetch wraps the socket error in its cause. When a host name resolves to more
// than one address (localhost is ::1 and 127.0.0.1), the cause is an
// AggregateError whose own message is empty and whose detail is in errors[].
function describeCause(cause) {
  if (cause instanceof AggregateError && cause.errors.length > 0) {
    return cause.errors.map(describeCause).join('; ');
  }
  if (cause instanceof Error) {
    if (cause.message) return cause.message;
    if (typeof cause.code === 'string' && cause.code) return cause.code;
    return cause.name;
  }
  return String(cause);
}

function describe(err) {
  if (err instanceof Error) {
    const message = err.message || err.name;
    return err.cause === undefined ? message : `${message} (${describeCause(err.cause)})`;
  }
  return String(err);
}

// Step 1: the environment.
const url = process.env.LIVEKIT_URL;
const apiKey = process.env.LIVEKIT_API_KEY;
const apiSecret = process.env.LIVEKIT_API_SECRET;

const missing = [];
if (!url) missing.push('LIVEKIT_URL');
if (!apiKey) missing.push('LIVEKIT_API_KEY');
if (!apiSecret) missing.push('LIVEKIT_API_SECRET');
if (missing.length > 0) {
  fail(`missing ${missing.join(', ')}. Source scripts/mobile/env.sh first.`);
}

let parsedUrl;
try {
  parsedUrl = new URL(url);
} catch {
  fail(`LIVEKIT_URL is not a valid URL: ${JSON.stringify(url)}. env.sh's livekit_url_for gives ws://<host>:7880.`);
}
const httpScheme = HTTP_SCHEME_FOR.get(parsedUrl.protocol);
if (httpScheme === undefined) {
  fail(`LIVEKIT_URL is ${url}; its scheme must be ws://, wss://, http:// or https://`);
}
// The SDK resolves its Twirp routes against the origin and drops any path,
// query or fragment, and the clients append their own. A LIVEKIT_URL carrying
// any of them would have this check probe something other than what the
// clients use, so only a bare origin is accepted.
if (parsedUrl.username || parsedUrl.password || parsedUrl.pathname !== '/' || parsedUrl.search || parsedUrl.hash) {
  fail(`LIVEKIT_URL is ${url}; expected a bare scheme://host:port with no credentials, path, query or fragment`);
}
const httpUrl = `${httpScheme}//${parsedUrl.host}`;

// Step 2: the SDK surface. The SDK is a dependency of packages/server, not of
// the repository root, so plain resolution from scripts/ would not find it.
// Resolving through the server's manifest picks up the exact version the
// server itself uses, which is the version this check is meant to be about.
// The check exists to catch SDK drift, so an export that has gone away is
// reported as that, not as a TypeError thrown later inside an error handler.
const serverRequire = createRequire(path.join(here, '..', '..', 'packages', 'server', 'package.json'));
const sdk = serverRequire('livekit-server-sdk');
const missingExports = ['AccessToken', 'RoomServiceClient', 'ServerError'].filter(
  (name) => typeof sdk[name] !== 'function',
);
if (missingExports.length > 0) {
  fail(`the installed livekit-server-sdk no longer exports ${missingExports.join(', ')}; this check needs updating for it`);
}
const { AccessToken, RoomServiceClient, ServerError } = sdk;

// Step 3: the join token.
const token = new AccessToken(apiKey, apiSecret, { identity: 'mobile-run-check', ttl: '5m' });
token.addGrant({ room: ROOM, roomJoin: true, canPublish: true, canSubscribe: true, canPublishData: true });
const jwt = await token.toJwt();

const parts = jwt.split('.');
if (parts.length !== 3) fail(`the minted token is not a JWT (${parts.length} parts)`);
const payload = JSON.parse(Buffer.from(parts[1], 'base64url').toString('utf8'));
if (payload.video?.room !== ROOM) fail(`the token's room grant is ${String(payload.video?.room)}, expected ${ROOM}`);
if (payload.video?.roomJoin !== true) fail('the token has no roomJoin grant');
console.log(`token minted for ${payload.sub} (${jwt.length} chars)`);

// Step 4: reach the server and make sure it is LiveKit. An HTTP error status
// alone says nothing about who sent it: any web server on the port answers a
// POST with some 4xx or 5xx. A Twirp server answers a call without credentials
// with a Twirp error, a JSON object carrying a string code and msg. That shape
// is what tells LiveKit apart from whatever else might hold the port, and
// only after it do the statuses of later steps mean what LiveKit means by them.
function isTwirpError(contentType, body) {
  if (!contentType || !contentType.toLowerCase().startsWith('application/json')) return false;
  try {
    const parsed = JSON.parse(body);
    return parsed !== null && typeof parsed === 'object' && typeof parsed.code === 'string' && typeof parsed.msg === 'string';
  } catch {
    return false;
  }
}

let probe;
try {
  const response = await fetch(new URL(LIST_ROOMS_PATH, httpUrl), {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: '{}',
    signal: AbortSignal.timeout(REQUEST_TIMEOUT_SECONDS * 1000),
  });
  probe = { status: response.status, contentType: response.headers.get('content-type'), body: await response.text() };
} catch (err) {
  fail(`could not reach the LiveKit server at ${httpUrl}: ${describe(err)}`);
}
if (!isTwirpError(probe.contentType, probe.body)) {
  fail(
    `something that is not LiveKit answered at ${httpUrl}: an unauthenticated POST ${LIST_ROOMS_PATH} ` +
      `got HTTP ${probe.status} (${probe.contentType ?? 'no content type'}), not a Twirp error: ${excerpt(probe.body)}. ` +
      'Check which process listens on that port.',
  );
}
console.log(`server at ${httpUrl} speaks LiveKit's Twirp API`);

// For the Twirp steps: a ServerError carries the status of an answer, and the
// server that answered is known to be LiveKit by now. 401 and 403 are how it
// refuses credentials or grants; any other status is a fault on its side.
// Anything that is not a ServerError means no answer came back this time.
function failTwirpRequest(step, refusal, err) {
  if (err instanceof ServerError) {
    const code = typeof err.code === 'string' && err.code ? `, ${err.code}` : '';
    if (err.status === 401 || err.status === 403) {
      fail(`the LiveKit server at ${httpUrl} rejected ${refusal} (HTTP ${err.status}${code}): ${excerpt(err.message)}`);
    }
    fail(`the LiveKit server at ${httpUrl} failed ${step} (HTTP ${err.status}${code}): ${excerpt(err.message)}`);
  }
  fail(`could not reach the LiveKit server at ${httpUrl} during ${step}: ${describe(err)}`);
}

// Step 5: listRooms proves the API credentials sign an admin token the server
// accepts; a wrong key or secret is rejected here with 401.
const service = new RoomServiceClient(httpUrl, apiKey, apiSecret, { requestTimeout: REQUEST_TIMEOUT_SECONDS });
let rooms;
try {
  rooms = await service.listRooms();
} catch (err) {
  failTwirpRequest('listRooms', 'the API credentials', err);
}
console.log(`server reachable at ${httpUrl}, ${rooms.length} active room(s)`);

// Step 6: the RoomServiceClient signs its own admin tokens, so the join token
// minted above has not been shown to the server yet. /rtc/validate is the
// endpoint the client SDKs call when a connection fails: it runs the same token
// checks as a join (signature, expiry, a roomJoin grant) without opening a
// session, and answers 200 when a client holding this token would be let in.
// The URL is built by the URL parser, never by joining strings, so it always
// names that path on this origin.
const validateUrl = new URL('/rtc/validate', httpUrl);
validateUrl.searchParams.set('access_token', jwt);
let validation;
try {
  const response = await fetch(validateUrl, { signal: AbortSignal.timeout(REQUEST_TIMEOUT_SECONDS * 1000) });
  validation = { status: response.status, body: await response.text() };
} catch (err) {
  fail(`could not reach the LiveKit server at ${httpUrl} during /rtc/validate: ${describe(err)}`);
}
if (validation.status === 401 || validation.status === 403) {
  fail(`the LiveKit server at ${httpUrl} rejected the minted join token (HTTP ${validation.status}): ${excerpt(validation.body)}`);
}
if (validation.status !== 200) {
  fail(`the LiveKit server at ${httpUrl} failed /rtc/validate (HTTP ${validation.status}): ${excerpt(validation.body)}`);
}
console.log(`join token accepted by ${httpUrl}/rtc/validate`);

// Step 7: a room round trip proves the server acts on what the credentials
// grant, not only that it verifies their signature.
try {
  await service.createRoom({ name: ROOM, emptyTimeout: 10 });
  await service.deleteRoom(ROOM);
} catch (err) {
  failTwirpRequest('a room round trip', 'a room round trip', err);
}

console.log('LIVEKIT CHECK OK');
