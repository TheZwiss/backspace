import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { chmodSync, mkdirSync, mkdtempSync, rmSync, writeFileSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const sut = path.join(here, 'check-png.mjs');
const require = createRequire(path.join(here, '..', '..', 'packages', 'server', 'package.json'));
const sharp = require('sharp');

let work;
let goodPng;

before(async () => {
  work = mkdtempSync(path.join(tmpdir(), 'backspace-png-'));
  goodPng = path.join(work, 'good.png');
  const buffer = await sharp({
    create: { width: 400, height: 900, channels: 3, background: { r: 19, g: 19, b: 26 } },
  }).png().toBuffer();
  writeFileSync(goodPng, buffer);
});

after(() => {
  rmSync(work, { recursive: true, force: true });
});

// A copy of the good PNG with some header bytes overwritten, for the branches
// that need a file which passes the signature and size checks and then fails a
// later one.
function forged(name, edit) {
  const bytes = Buffer.from(readFileSync(goodPng));
  edit(bytes);
  const target = path.join(work, name);
  writeFileSync(target, bytes);
  return target;
}

// Every exit 1 names its reason on a single `check-png:` line. A Node stack
// trace also exits 1, so the exit code alone cannot tell the two apart.
function assertNamedReason(result, pattern) {
  assert.equal(result.code, 1, result.diagnostic);
  assert.match(result.stderr, /^check-png: [^\n]*\n$/, `not a single named reason:\n${result.stderr}`);
  assert.match(result.stderr, pattern);
}

// Permission bits do not stop root, so the unreadable cases prove nothing there.
const runsAsRoot = typeof process.getuid === 'function' && process.getuid() === 0;

// stderr is the script's own output and nothing else. The exec error's message
// repeats the command line (file names, `--min-width`), so folding it into
// stderr would let an assertion match the arguments instead of the reason the
// script gave. It is kept apart, for failure diagnostics only.
function check(args) {
  return new Promise((resolve) => {
    execFile(process.execPath, [sut, ...args], { timeout: 15_000 }, (err, stdout, stderr) => {
      resolve({ code: err?.code ?? 0, stdout, stderr, diagnostic: `${stderr}${err?.message ?? ''}` });
    });
  });
}

test('it accepts a real PNG and reports its dimensions', async () => {
  const result = await check([goodPng]);
  assert.equal(result.code, 0, result.diagnostic);
  assert.match(result.stdout, /PNG 400x900/);
});

test('it rejects a missing file', async () => {
  const result = await check([path.join(work, 'nope.png')]);
  assert.equal(result.code, 1);
  assert.match(result.stderr, /does not exist/i);
});

test('it rejects a file that is not a PNG', async () => {
  const notPng = path.join(work, 'not.png');
  writeFileSync(notPng, 'this is text, not a png');
  const result = await check([notPng]);
  assert.equal(result.code, 1);
  assert.match(result.stderr, /signature/i);
});

test('it rejects a truncated PNG', async () => {
  const truncated = path.join(work, 'short.png');
  writeFileSync(truncated, readFileSync(goodPng).subarray(0, 20));
  const result = await check([truncated]);
  assert.equal(result.code, 1);
  assert.match(result.stderr, /truncated|too small/i);
});

test('it enforces a minimum size when asked', async () => {
  const result = await check([goodPng, '--min-width', '1000']);
  assert.equal(result.code, 1);
  assert.match(result.stderr, /width/i);
});

test('it rejects a PNG cut off mid-file, after a readable header', async () => {
  const cut = path.join(work, 'cut.png');
  const whole = readFileSync(goodPng);
  writeFileSync(cut, whole.subarray(0, whole.length - 12));
  const result = await check([cut]);
  assert.equal(result.code, 1);
  assert.match(result.stderr, /no IEND chunk; it is truncated/);
});

test('it rejects a zero-byte file', async () => {
  const empty = path.join(work, 'empty.png');
  writeFileSync(empty, '');
  const result = await check([empty]);
  assert.equal(result.code, 1);
  assert.match(result.stderr, /0 bytes, too small/);
});

test('it enforces a minimum height and accepts a file that meets both minimums', async () => {
  const tooShort = await check([goodPng, '--min-height', '1000']);
  assert.equal(tooShort.code, 1);
  assert.match(tooShort.stderr, /height 900 is below the required 1000/);

  const fits = await check([goodPng, '--min-width', '300', '--min-height', '600']);
  assert.equal(fits.code, 0, fits.diagnostic);
  assert.match(fits.stdout, /PNG 400x900, \d+ bytes/);
});

test('it refuses a flag with a missing or non-numeric value instead of treating it as no minimum', async () => {
  for (const args of [[goodPng, '--min-width'], [goodPng, '--min-width', ''], [goodPng, '--min-height', '-5']]) {
    const result = await check(args);
    assert.equal(result.code, 1, `accepted ${JSON.stringify(args.slice(1))}`);
    assert.match(result.stderr, /needs a non-negative integer/);
  }
});

test('it refuses an unknown flag rather than ignoring it', async () => {
  const result = await check([goodPng, '--min-widht', '300']);
  assert.equal(result.code, 1);
  assert.match(result.stderr, /unknown argument --min-widht/);
});

test('it rejects a directory as not a regular file', async () => {
  const directory = path.join(work, 'a-directory.png');
  mkdirSync(directory);
  assertNamedReason(await check([directory]), /a-directory\.png is not a regular file/);
});

test('it rejects a PNG whose first chunk is not IHDR', async () => {
  const wrongType = forged('wrong-type.png', (bytes) => bytes.write('IDAT', 12, 'ascii'));
  assertNamedReason(await check([wrongType]), /has no IHDR chunk; it is truncated or corrupt/);
});

test('it rejects a PNG whose IHDR chunk has the wrong length', async () => {
  const wrongLength = forged('wrong-length.png', (bytes) => bytes.writeUInt32BE(14, 8));
  assertNamedReason(await check([wrongLength]), /has no IHDR chunk; it is truncated or corrupt/);
});

test('it rejects a PNG that reports a zero width or height', async () => {
  const zeroWidth = forged('zero-width.png', (bytes) => bytes.writeUInt32BE(0, 16));
  assertNamedReason(await check([zeroWidth]), /reports 0x900$/m);

  const zeroHeight = forged('zero-height.png', (bytes) => bytes.writeUInt32BE(0, 20));
  assertNamedReason(await check([zeroHeight]), /reports 400x0$/m);
});

test('it names a path through a regular file instead of calling it missing', async () => {
  const throughFile = path.join(goodPng, 'inner.png');
  const result = await check([throughFile]);
  assertNamedReason(result, /is not a directory \(ENOTDIR\)/);
  assert.doesNotMatch(result.stderr, /does not exist/);
});

test('it names an unreadable file instead of crashing', { skip: runsAsRoot && 'permission bits do not apply to root' }, async () => {
  const unreadable = path.join(work, 'unreadable.png');
  writeFileSync(unreadable, readFileSync(goodPng));
  chmodSync(unreadable, 0o000);
  try {
    const result = await check([unreadable]);
    assertNamedReason(result, /unreadable\.png cannot be read: permission denied \(EACCES\)/);
  } finally {
    chmodSync(unreadable, 0o600);
  }
});

test('it names a file in an unreadable directory instead of calling it missing', { skip: runsAsRoot && 'permission bits do not apply to root' }, async () => {
  const closed = path.join(work, 'closed');
  mkdirSync(closed);
  const inside = path.join(closed, 'inside.png');
  writeFileSync(inside, readFileSync(goodPng));
  chmodSync(closed, 0o000);
  try {
    const result = await check([inside]);
    assertNamedReason(result, /inside\.png cannot be read: permission denied \(EACCES\)/);
    assert.doesNotMatch(result.stderr, /does not exist/);
  } finally {
    chmodSync(closed, 0o700);
  }
});
