import sharp from 'sharp';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const { safeFetchMock } = vi.hoisted(() => ({ safeFetchMock: vi.fn() }));

vi.mock('./ssrf.js', () => ({ safeFetch: safeFetchMock }));
vi.mock('../ws/handler.js', () => ({ connectionManager: {} }));
vi.mock('../db/index.js', () => ({ getDb: vi.fn(), schema: {} }));

const { probeRemoteImageDimensions } = await import('./embedResolver.js');

/** A phone-camera JPEG: landscape pixels plus EXIF Orientation 6 (display rotated 90° clockwise). */
async function phoneJpeg(storedWidth: number, storedHeight: number): Promise<Buffer> {
  return sharp({ create: { width: storedWidth, height: storedHeight, channels: 3, background: { r: 40, g: 80, b: 160 } } })
    .jpeg()
    .withMetadata({ orientation: 6 })
    .toBuffer();
}

function serve(body: Buffer): void {
  safeFetchMock.mockResolvedValue(new Response(new Uint8Array(body), { status: 206 }));
}

describe('probeRemoteImageDimensions', () => {
  beforeEach(() => {
    safeFetchMock.mockReset();
  });

  it('reports the displayed (portrait) size of a rotated phone photo', async () => {
    serve(await phoneJpeg(1200, 900));

    await expect(probeRemoteImageDimensions('https://example.test/phone.jpg'))
      .resolves.toEqual({ width: 900, height: 1200 });
  });

  it('reports the stored size of an image without an Orientation tag', async () => {
    serve(await sharp({ create: { width: 1200, height: 900, channels: 3, background: { r: 0, g: 0, b: 0 } } }).png().toBuffer());

    await expect(probeRemoteImageDimensions('https://example.test/plain.png'))
      .resolves.toEqual({ width: 1200, height: 900 });
  });

  it('returns null when the bytes are not an image', async () => {
    serve(Buffer.from('<html>not an image</html>'));

    await expect(probeRemoteImageDimensions('https://example.test/page')).resolves.toBeNull();
  });
});
