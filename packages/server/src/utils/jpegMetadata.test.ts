import fs from 'fs';
import os from 'os';
import path from 'path';
import sharp from 'sharp';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { minimalOrientationExif, stripJpegFileMetadata, stripJpegMetadata } from './jpegMetadata.js';

const SECRET = 'SECRET-DESCRIPTION-0042';

/** A gradient, so the compressed data is not trivially uniform. */
async function pixels(width: number, height: number): Promise<ReturnType<typeof sharp>> {
  const raw = Buffer.alloc(width * height * 3);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const o = (y * width + x) * 3;
      raw[o] = (x * 255) / width;
      raw[o + 1] = (y * 255) / height;
      raw[o + 2] = 128;
    }
  }
  return sharp(raw, { raw: { width, height, channels: 3 } });
}

/** A phone-like JPEG: GPS + description in EXIF, Orientation 6, an ICC profile and XMP. */
async function phoneJpeg(opts: { progressive?: boolean } = {}): Promise<Buffer> {
  return (await pixels(320, 240))
    .jpeg({ quality: 90, progressive: opts.progressive ?? false })
    .withIccProfile('p3')
    .withMetadata({ orientation: 6 })
    .withExifMerge({
      IFD0: { ImageDescription: SECRET, Make: 'PhoneMaker', Model: 'Phone 15' },
      IFD3: { GPSLatitudeRef: 'N', GPSLatitude: '48/1 51/1 24/1', GPSLongitudeRef: 'E', GPSLongitude: '2/1 21/1 7/1' },
    })
    .withXmp(`<x:xmpmeta xmlns:x="adobe:ns:meta/"><rdf:RDF xmlns:rdf="http://www.w3.org/1999/02/22-rdf-syntax-ns#"><rdf:Description>${SECRET}-xmp</rdf:Description></rdf:RDF></x:xmpmeta>`)
    .toBuffer();
}

/** Insert raw bytes right after SOI. */
function afterSoi(jpeg: Buffer, extra: Buffer): Buffer {
  return Buffer.concat([jpeg.subarray(0, 2), extra, jpeg.subarray(2)]);
}

function segment(marker: number, payload: string): Buffer {
  const body = Buffer.from(payload, 'latin1');
  const head = Buffer.from([0xff, marker, 0, 0]);
  head.writeUInt16BE(body.length + 2, 2);
  return Buffer.concat([head, body]);
}

/** The compressed image data: from the first SOS marker to the end-of-image marker. */
function scanData(jpeg: Buffer): Buffer {
  const sos = jpeg.indexOf(Buffer.from([0xff, 0xda]));
  const eoi = jpeg.lastIndexOf(Buffer.from([0xff, 0xd9]));
  return jpeg.subarray(sos, eoi + 2);
}

async function decoded(jpeg: Buffer): Promise<Buffer> {
  return sharp(jpeg).raw().toBuffer();
}

describe('stripJpegMetadata', () => {
  it('removes GPS, device and XMP, keeps Orientation and the ICC profile', async () => {
    const input = await phoneJpeg();
    expect(input.includes(SECRET)).toBe(true);
    const before = await sharp(input).metadata();
    expect(before.orientation).toBe(6);

    const output = stripJpegMetadata(input, before.orientation);
    expect(output).not.toBeNull();
    const out = output ?? Buffer.alloc(0);

    expect(out.includes(SECRET)).toBe(false);
    expect(out.includes('PhoneMaker')).toBe(false);
    const after = await sharp(out).metadata();
    expect(after.orientation).toBe(6);
    expect(after.xmp).toBeUndefined();
    expect(after.icc?.equals(before.icc ?? Buffer.alloc(1))).toBe(true);
    expect(after.exif?.equals(minimalOrientationExif(6).subarray(4))).toBe(true);
    expect(out.length).toBeLessThan(input.length);
  });

  it('copies the compressed image data byte for byte (lossless)', async () => {
    const input = await phoneJpeg();
    const out = stripJpegMetadata(input, 6) ?? Buffer.alloc(0);

    expect(scanData(out).equals(scanData(input))).toBe(true);
    expect((await decoded(out)).equals(await decoded(input))).toBe(true);
  });

  it('handles progressive JPEGs (several scans)', async () => {
    const input = await phoneJpeg({ progressive: true });
    const out = stripJpegMetadata(input, 6) ?? Buffer.alloc(0);

    expect(out.includes(SECRET)).toBe(false);
    expect(scanData(out).equals(scanData(input))).toBe(true);
    expect((await decoded(out)).equals(await decoded(input))).toBe(true);
  });

  it('drops comments, IPTC/maker APP segments and data after the end-of-image marker', async () => {
    const base = await (await pixels(64, 64)).jpeg().toBuffer();
    const withJunk = Buffer.concat([
      afterSoi(base, Buffer.concat([segment(0xfe, `${SECRET}-com`), segment(0xed, `Photoshop 3.0\0${SECRET}-iptc`)])),
      Buffer.from(`${SECRET}-trailer: motion photo video bytes`),
    ]);

    const out = stripJpegMetadata(withJunk, undefined) ?? Buffer.alloc(0);

    expect(out.includes(SECRET)).toBe(false);
    expect(out.subarray(-2).equals(Buffer.from([0xff, 0xd9]))).toBe(true);
    expect((await sharp(out).metadata()).exif).toBeUndefined();
    expect((await decoded(out)).equals(await decoded(base))).toBe(true);
  });

  it('keeps the APP14 Adobe segment', async () => {
    const base = await (await pixels(64, 64)).jpeg().toBuffer();
    const adobe = segment(0xee, 'Adobe\0\x64\0\0\0\0\x01');
    const input = afterSoi(base, Buffer.concat([adobe, segment(0xfe, 'comment')]));

    const out = stripJpegMetadata(input, undefined) ?? Buffer.alloc(0);

    expect(out.includes(adobe)).toBe(true);
    expect(out.includes('comment')).toBe(false);
  });

  it('returns null when there is nothing to remove', async () => {
    const clean = await (await pixels(64, 64)).jpeg().toBuffer();
    expect(stripJpegMetadata(clean, undefined)).toBeNull();
  });

  it('returns null for data that is not a complete JPEG', async () => {
    const input = await phoneJpeg();
    expect(stripJpegMetadata(Buffer.from('not a jpeg at all'), undefined)).toBeNull();
    expect(stripJpegMetadata(input.subarray(0, input.length - 200), 6)).toBeNull(); // truncated scan
    expect(stripJpegMetadata(input.subarray(0, 40), 6)).toBeNull(); // truncated header
    const badLength = Buffer.from(input);
    badLength.writeUInt16BE(0xffff, 4); // first segment claims to run past the end
    expect(stripJpegMetadata(badLength, 6)).toBeNull();
  });
});

describe('stripJpegFileMetadata', () => {
  let dir: string;

  beforeEach(() => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), 'jpeg-strip-'));
  });

  afterEach(() => {
    fs.rmSync(dir, { recursive: true, force: true });
  });

  it('rewrites the file in place and leaves no temp file', async () => {
    const file = path.join(dir, 'photo.jpg');
    fs.writeFileSync(file, await phoneJpeg());

    await expect(stripJpegFileMetadata(file)).resolves.toBe(true);

    const out = fs.readFileSync(file);
    expect(out.includes(SECRET)).toBe(false);
    expect((await sharp(out).metadata()).orientation).toBe(6);
    expect(fs.readdirSync(dir)).toEqual(['photo.jpg']);
  });

  it('leaves a file that is not a JPEG untouched', async () => {
    const file = path.join(dir, 'fake.jpg');
    fs.writeFileSync(file, 'plain text named .jpg');

    await expect(stripJpegFileMetadata(file)).resolves.toBe(false);
    expect(fs.readFileSync(file, 'utf8')).toBe('plain text named .jpg');
    expect(fs.readdirSync(dir)).toEqual(['fake.jpg']);
  });
});
