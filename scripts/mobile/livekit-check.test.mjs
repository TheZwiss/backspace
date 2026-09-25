import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import http from 'node:http';
import net from 'node:net';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const sut = path.join(here, 'livekit-check.mjs');

function runCheck(env) {
  return new Promise((resolve) => {
    execFile(process.execPath, [sut], { env: { ...process.env, ...env }, timeout: 30_000 },
      (err, stdout, stderr) => {
        resolve({ code: err?.code ?? 0, stdout, stderr: stderr + (err?.message ?? '') });
      });
  });
}

const DEV_CREDENTIALS = { LIVEKIT_API_KEY: 'devkey', LIVEKIT_API_SECRET: 'secret' };

// A port the kernel just handed out and that is closed again, so a connect to
// it is refused. A fixed low port would not do: fetch blocks ports such as 1
// on its own "bad port" list and fails without ever opening a socket.
function freedPort() {
  return new Promise((resolve, reject) => {
    const server = net.createServer();
    server.once('error', reject);
    server.listen(0, '127.0.0.1', () => {
      const { port } = server.address();
      server.close(() => resolve(port));
    });
  });
}

function sendJson(res, status, body) {
  res.writeHead(status, { 'Content-Type': 'application/json' });
  res.end(JSON.stringify(body));
}

function sendText(res, status, body) {
  res.writeHead(status, { 'Content-Type': 'text/plain; charset=utf-8' });
  res.end(body);
}

const TWIRP_UNAUTHENTICATED = { code: 'unauthenticated', msg: 'permissions denied' };

// The answers a LiveKit server gives when everything is in order, captured
// from livekit-server 1.13.7 --dev: a Twirp call without credentials gets a
// Twirp error, one with credentials gets its result, and /rtc/validate answers
// 200 "success". A test overrides one route to reach one failure branch.
const LIVEKIT_ROUTES = {
  'POST /twirp/livekit.RoomService/ListRooms': (req, res) => {
    if (!req.headers.authorization) return sendJson(res, 401, TWIRP_UNAUTHENTICATED);
    return sendJson(res, 200, { rooms: [] });
  },
  'GET /rtc/validate': (req, res) => sendText(res, 200, 'success'),
  'POST /twirp/livekit.RoomService/CreateRoom': (req, res) => sendJson(res, 200, { name: 'stub-room' }),
  'POST /twirp/livekit.RoomService/DeleteRoom': (req, res) => sendJson(res, 200, {}),
};

// A local HTTP server standing in for LiveKit (or for something else on the
// port), so the branches after the first request run without the dev server.
// Every request is recorded as { method, url }.
async function withStub(routes, fallback, body) {
  const requests = [];
  const server = http.createServer((req, res) => {
    req.resume();
    req.on('end', () => {
      requests.push({ method: req.method, url: req.url });
      const pathname = new URL(req.url, 'http://stub').pathname;
      const handler = routes[`${req.method} ${pathname}`] ?? fallback;
      handler(req, res);
    });
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address();
  try {
    return await body(`ws://127.0.0.1:${port}`, requests);
  } finally {
    server.closeAllConnections();
    await new Promise((resolve) => server.close(resolve));
  }
}

const notFound = (req, res) => sendText(res, 404, '404 page not found');

test('it fails with a named reason when the credentials are missing', async () => {
  const result = await runCheck({ LIVEKIT_URL: '', LIVEKIT_API_KEY: '', LIVEKIT_API_SECRET: '' });
  assert.equal(result.code, 1);
  assert.match(result.stderr + result.stdout, /LIVEKIT_URL/);
  assert.match(result.stderr + result.stdout, /LIVEKIT_API_KEY/);
  assert.match(result.stderr + result.stdout, /LIVEKIT_API_SECRET/);
});

test('it names a LIVEKIT_URL that does not parse instead of calling it unreachable', async () => {
  for (const url of ['ws://bad host:1', 'ws://127.0.0.1:9;touch x', 'http://[::1', 'ws://a:99999', 'http://:80']) {
    const result = await runCheck({ LIVEKIT_URL: url, ...DEV_CREDENTIALS });
    assert.equal(result.code, 1, `${url}: expected exit 1, got ${result.code}`);
    assert.match(result.stderr, /LIVEKIT_URL is not a valid URL/, url);
    assert.doesNotMatch(result.stderr, /could not reach/i, url);
  }
});

test('it refuses a LIVEKIT_URL with a path, query or fragment before sending anything', async () => {
  await withStub(LIVEKIT_ROUTES, notFound, async (base, requests) => {
    for (const url of [`${base}?x=1`, `${base}/prefix`, `${base}#frag`]) {
      const result = await runCheck({ LIVEKIT_URL: url, ...DEV_CREDENTIALS });
      assert.equal(result.code, 1, `${url}: expected exit 1, got ${result.code}`);
      assert.match(result.stderr, /expected a bare scheme:\/\/host:port/, url);
      assert.doesNotMatch(result.stdout, /LIVEKIT CHECK OK/, url);
    }
    assert.deepEqual(requests, []);
  });
});

test('it fails with a reachability message when nothing is listening', async () => {
  const port = await freedPort();
  const result = await runCheck({ LIVEKIT_URL: `ws://127.0.0.1:${port}`, ...DEV_CREDENTIALS });
  assert.equal(result.code, 1);
  assert.match(result.stderr + result.stdout, /could not reach/i);
  assert.match(result.stderr + result.stdout, /ECONNREFUSED/);
});

test('it keeps the refusal reason for a host name with several addresses', async () => {
  // localhost resolves to ::1 and 127.0.0.1, and fetch then reports the
  // refusals in an AggregateError whose own message is empty.
  const port = await freedPort();
  const result = await runCheck({ LIVEKIT_URL: `ws://localhost:${port}`, ...DEV_CREDENTIALS });
  assert.equal(result.code, 1);
  assert.match(result.stderr, /could not reach/i);
  assert.match(result.stderr, new RegExp(`ECONNREFUSED \\S*:${port}`));
  assert.doesNotMatch(result.stderr, /\(\)/);
});

test('it says something other than LiveKit answered when the port holds a plain web server', async () => {
  const htmlError = (req, res) => {
    res.writeHead(501, { 'Content-Type': 'text/html;charset=utf-8' });
    res.end(`<!DOCTYPE HTML>\n<html>\n<body>\n<h1>Error response</h1>\n<p>Unsupported method ('${req.method}')</p>\n${'<p>padding</p>\n'.repeat(40)}</body>\n</html>\n`);
  };
  await withStub({}, htmlError, async (base) => {
    const result = await runCheck({ LIVEKIT_URL: base, ...DEV_CREDENTIALS });
    assert.equal(result.code, 1);
    assert.match(result.stderr, /something that is not LiveKit answered/);
    assert.match(result.stderr, /HTTP 501/);
    assert.doesNotMatch(result.stderr, /rejected/);
    // The HTML page is cut to an excerpt on the failure line, not dumped whole.
    const failure = result.stderr.split('\n').find((line) => line.startsWith('LIVEKIT CHECK FAILED'));
    assert.ok(failure, result.stderr);
    assert.ok(failure.length < 600, `failure line is ${failure.length} chars`);
    const paddingLines = result.stderr.match(/padding/g) ?? [];
    assert.ok(paddingLines.length < 40, `the page's ${paddingLines.length} padding lines reached the output`);
  });
});

test('it reports a LiveKit server error as a failure, not as rejected credentials', async () => {
  const routes = {
    ...LIVEKIT_ROUTES,
    'POST /twirp/livekit.RoomService/ListRooms': (req, res) => {
      if (!req.headers.authorization) return sendJson(res, 401, TWIRP_UNAUTHENTICATED);
      return sendJson(res, 500, { code: 'internal', msg: 'store unavailable' });
    },
  };
  await withStub(routes, notFound, async (base) => {
    const result = await runCheck({ LIVEKIT_URL: base, ...DEV_CREDENTIALS });
    assert.equal(result.code, 1);
    assert.match(result.stderr, /failed listRooms \(HTTP 500, internal\): store unavailable/);
    assert.doesNotMatch(result.stderr, /rejected/);
  });
});

test('it fails when /rtc/validate refuses the minted join token', async () => {
  const routes = {
    ...LIVEKIT_ROUTES,
    'GET /rtc/validate': (req, res) => sendText(res, 401, 'invalid authorization token'),
  };
  await withStub(routes, notFound, async (base, requests) => {
    const result = await runCheck({ LIVEKIT_URL: base, ...DEV_CREDENTIALS });
    assert.equal(result.code, 1, `expected exit 1, got ${result.code}:\n${result.stdout}\n${result.stderr}`);
    assert.match(result.stderr, /rejected the minted join token \(HTTP 401\): invalid authorization token/);
    assert.doesNotMatch(result.stdout, /LIVEKIT CHECK OK/);
    assert.ok(requests.some((r) => r.method === 'GET' && r.url.startsWith('/rtc/validate?')));
  });
});

test('it fails when the room round trip is refused', async () => {
  const routes = {
    ...LIVEKIT_ROUTES,
    'POST /twirp/livekit.RoomService/CreateRoom': (req, res) =>
      sendJson(res, 403, { code: 'permission_denied', msg: 'permissions denied' }),
  };
  await withStub(routes, notFound, async (base) => {
    const result = await runCheck({ LIVEKIT_URL: base, ...DEV_CREDENTIALS });
    assert.equal(result.code, 1, `expected exit 1, got ${result.code}:\n${result.stdout}\n${result.stderr}`);
    assert.match(result.stderr, /rejected a room round trip \(HTTP 403, permission_denied\)/);
    assert.doesNotMatch(result.stdout, /LIVEKIT CHECK OK/);
  });
});

test('it presents the minted token to /rtc/validate on the server origin', async () => {
  await withStub(LIVEKIT_ROUTES, notFound, async (base, requests) => {
    // A trailing slash is still a bare origin.
    const result = await runCheck({ LIVEKIT_URL: `${base}/`, ...DEV_CREDENTIALS });
    assert.equal(result.code, 0, `expected exit 0, got ${result.code}:\n${result.stdout}\n${result.stderr}`);
    assert.match(result.stdout, /LIVEKIT CHECK OK/);
    const validations = requests.filter((r) => r.method === 'GET');
    assert.equal(validations.length, 1);
    const validate = new URL(validations[0].url, 'http://stub');
    assert.equal(validate.pathname, '/rtc/validate');
    assert.deepEqual([...validate.searchParams.keys()], ['access_token']);
    assert.equal(validate.searchParams.get('access_token').split('.').length, 3);
  });
});

test('it fails when the dev server rejects the credentials', async () => {
  // Requires scripts/mobile/livekit-dev.sh start. A wrong secret must fail the
  // check, or a green run would prove nothing about the credentials.
  const result = await runCheck({
    LIVEKIT_URL: 'ws://127.0.0.1:7880',
    LIVEKIT_API_KEY: 'devkey',
    LIVEKIT_API_SECRET: 'not-the-dev-secret',
  });
  assert.equal(result.code, 1, `expected exit 1, got ${result.code}:\n${result.stdout}\n${result.stderr}`);
  assert.match(result.stderr, /rejected the API credentials \(HTTP 401\)/);
  assert.doesNotMatch(result.stdout, /LIVEKIT CHECK OK/);
});

test('it succeeds against the dev server', async () => {
  // Requires scripts/mobile/livekit-dev.sh start. The phase runs it first.
  const result = await runCheck({ LIVEKIT_URL: 'ws://127.0.0.1:7880', ...DEV_CREDENTIALS });
  assert.equal(result.code, 0, `expected exit 0, got ${result.code}:\n${result.stdout}\n${result.stderr}`);
  assert.match(result.stdout, /LIVEKIT CHECK OK/);
});
