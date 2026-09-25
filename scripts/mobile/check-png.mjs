#!/usr/bin/env node
/**
 * Asserts that a file is a readable PNG and prints its dimensions.
 *
 * Screenshot evidence is only evidence if somebody checked it is an image. A
 * screenshot tool that failed silently leaves a zero-byte or truncated file,
 * and a judge asked to score it would either hallucinate a description or
 * report a tooling failure as a design failure. This rejects it first.
 *
 * Usage: node scripts/mobile/check-png.mjs <file> [--min-width N] [--min-height N]
 * Exit 0 with a one-line report, or 1 with a named reason.
 */
import { readFileSync, statSync } from 'node:fs';

const SIGNATURE = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
const USAGE = 'usage: check-png.mjs <file> [--min-width N] [--min-height N]';

function fail(message) {
  console.error(`check-png: ${message}`);
  process.exit(1);
}

// Every filesystem error becomes a named reason. Only ENOENT means the file is
// missing; a permission problem or a path through a regular file is a
// different fault with a different fix, so each is named as what it is, and an
// unexpected code is passed through verbatim rather than guessed at.
const FS_REASONS = {
  ENOENT: 'does not exist',
  EACCES: 'cannot be read: permission denied (EACCES)',
  EPERM: 'cannot be read: operation not permitted (EPERM)',
  ENOTDIR: 'cannot be reached: a component of its path is not a directory (ENOTDIR)',
  ELOOP: 'cannot be reached: too many levels of symbolic links (ELOOP)',
  ENAMETOOLONG: 'cannot be reached: the path is too long (ENAMETOOLONG)',
  EISDIR: 'is not a regular file',
};

function failOnFsError(target, error) {
  const code = error && typeof error === 'object' && 'code' in error ? String(error.code) : '';
  const known = Object.hasOwn(FS_REASONS, code) ? FS_REASONS[code] : undefined;
  const detail = error instanceof Error ? error.message : String(error);
  fail(`${target} ${known ?? `cannot be read: ${detail}`}`);
}

const args = process.argv.slice(2);
const file = args[0];
if (!file || file.startsWith('--')) {
  fail(USAGE);
}

// Every argument after the file is a known flag followed by its value. An
// unknown or misspelled flag is refused rather than ignored: a gate that
// silently drops `--min-widht 300` passes a screenshot it was told to reject.
const limits = { '--min-width': 0, '--min-height': 0 };
for (let index = 1; index < args.length; index += 2) {
  const name = args[index];
  if (!Object.hasOwn(limits, name)) fail(`unknown argument ${name}; ${USAGE}`);
  const raw = args[index + 1];
  // Digits only: Number('') and Number(' ') are 0, which would turn a missing
  // value into "no minimum" instead of an error.
  if (raw === undefined || !/^\d+$/.test(raw)) fail(`${name} needs a non-negative integer, got ${String(raw)}`);
  limits[name] = Number(raw);
}
const minWidth = limits['--min-width'];
const minHeight = limits['--min-height'];

let stat;
try {
  stat = statSync(file);
} catch (error) {
  failOnFsError(file, error);
}
if (!stat.isFile()) fail(`${file} is not a regular file`);

// stat succeeds on a file its owner cannot read, so the read has its own guard.
let buffer;
try {
  buffer = readFileSync(file);
} catch (error) {
  failOnFsError(file, error);
}
if (buffer.length === 0) fail(`${file} is 0 bytes, too small to be a PNG`);
// The signature is compared against whatever bytes exist before the size is
// judged, so a short text file is named as "not a PNG" and only a file that
// starts like a PNG and then stops is named as too small.
const head = buffer.subarray(0, SIGNATURE.length);
if (!head.equals(SIGNATURE.subarray(0, head.length))) fail(`${file} does not start with the PNG signature`);
// 8 signature bytes + 4 length + 4 "IHDR" + 8 dimensions = 24 bytes minimum
// before the header is even readable.
if (buffer.length < 24) fail(`${file} is ${buffer.length} bytes, too small to be a PNG`);
// The first chunk must be IHDR, and IHDR's data is always 13 bytes long.
if (buffer.subarray(12, 16).toString('ascii') !== 'IHDR' || buffer.readUInt32BE(8) !== 13) {
  fail(`${file} has no IHDR chunk; it is truncated or corrupt`);
}

const width = buffer.readUInt32BE(16);
const height = buffer.readUInt32BE(20);
if (width === 0 || height === 0) fail(`${file} reports ${width}x${height}`);

// A PNG that ends without IEND was written by a tool that died mid-write. The
// IEND chunk is the last 12 bytes: a zero length, the type "IEND", and a CRC,
// so its type sits exactly eight bytes before the end.
if (buffer.length < 24 + 12 || buffer.subarray(buffer.length - 8, buffer.length - 4).toString('ascii') !== 'IEND') {
  fail(`${file} has no IEND chunk; it is truncated`);
}

if (minWidth > 0 && width < minWidth) fail(`${file} width ${width} is below the required ${minWidth}`);
if (minHeight > 0 && height < minHeight) fail(`${file} height ${height} is below the required ${minHeight}`);

console.log(`${file}: PNG ${width}x${height}, ${buffer.length} bytes`);
