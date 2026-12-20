import fs from 'fs';
import os from 'os';
import path from 'path';
import sharp from 'sharp';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { generateThumbnail, probeImageDimensions } from './thumbnail.js';

const RED = { r: 255, g: 0, b: 0 };
const BLUE = { r: 0, g: 0, b: 255 };

/**
 * An upright portrait picture, red top half over blue bottom half, of
 * `width`×`height` displayed pixels.
 */
async function uprightPortrait(width: number, height: number): Promise<Buffer> {
  const half = Math.floor(height / 2);
  return sharp({ create: { width, height, channels: 3, background: BLUE } })
    .composite([{
      input: { create: { width, height: half, channels: 3, background: RED } },
      top: 0,
      left: 0,
    }])
    .png()
    .toBuffer();
}

/**
 * The same picture the way a phone camera writes it: landscape pixels (the
 * upright picture turned 90° counter-clockwise) plus EXIF Orientation 6,
 * "rotate 90° clockwise to display".
 */
async function writePhoneJpeg(file: string, width: number, height: number): Promise<void> {
  const landscapePixels = await sharp(await uprightPortrait(width, height)).rotate(-90).toBuffer();
  await sharp(landscapePixels).jpeg({ quality: 90 }).withMetadata({ orientation: 6 }).toFile(file);
}

async function pixelAt(file: string, x: number, y: number): Promise<{ r: number; g: number; b: number }> {
  const { data, info } = await sharp(file).raw().toBuffer({ resolveWithObject: true });
  const offset = (y * info.width + x) * info.channels;
  return { r: data[offset] ?? 0, g: data[offset + 1] ?? 0, b: data[offset + 2] ?? 0 };
}

function isReddish(p: { r: number; g: number; b: number }): boolean {
  return p.r > 200 && p.b < 60;
}

describe('thumbnail EXIF orientation', () => {
  let dir: string;

  beforeEach(() => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), 'thumb-orient-'));
  });

  afterEach(() => {
    fs.rmSync(dir, { recursive: true, force: true });
  });

  it('reports the displayed (portrait) size of a rotated phone photo', async () => {
    const file = path.join(dir, 'phone.jpg');
    await writePhoneJpeg(file, 900, 1200);

    // Sanity: the stored pixels really are landscape.
    const raw = await sharp(file).metadata();
    expect({ width: raw.width, height: raw.height, orientation: raw.orientation })
      .toEqual({ width: 1200, height: 900, orientation: 6 });

    await expect(probeImageDimensions(file)).resolves.toEqual({ width: 900, height: 1200 });
  });

  it('writes an upright portrait thumbnail for a rotated phone photo', async () => {
    const file = path.join(dir, 'phone.jpg');
    await writePhoneJpeg(file, 900, 1200);

    const thumbName = await generateThumbnail(file, 'image/jpeg', dir);
    expect(thumbName).toBe('phone_thumb.webp');

    const thumbPath = path.join(dir, thumbName ?? '');
    const meta = await sharp(thumbPath).metadata();
    expect(meta.width).toBe(800);
    expect(meta.height).toBeGreaterThan(meta.width);
    // Red is the top of the upright picture: it must be on top in the thumbnail.
    expect(isReddish(await pixelAt(thumbPath, 400, 10))).toBe(true);
    expect(isReddish(await pixelAt(thumbPath, 400, (meta.height ?? 0) - 10))).toBe(false);
  });

  it('skips the thumbnail when the displayed width is already small', async () => {
    // Stored 1000 px wide, but displayed 600 px wide once rotated.
    const file = path.join(dir, 'narrow.jpg');
    await writePhoneJpeg(file, 600, 1000);

    await expect(generateThumbnail(file, 'image/jpeg', dir)).resolves.toBeNull();
    await expect(probeImageDimensions(file)).resolves.toEqual({ width: 600, height: 1000 });
  });

  it('leaves images without an Orientation tag as they are', async () => {
    const file = path.join(dir, 'plain.png');
    await sharp({ create: { width: 1600, height: 900, channels: 3, background: BLUE } }).png().toFile(file);

    await expect(probeImageDimensions(file)).resolves.toEqual({ width: 1600, height: 900 });
    const thumbName = await generateThumbnail(file, 'image/png', dir);
    const meta = await sharp(path.join(dir, thumbName ?? '')).metadata();
    expect({ width: meta.width, height: meta.height }).toEqual({ width: 800, height: 450 });
  });
});
