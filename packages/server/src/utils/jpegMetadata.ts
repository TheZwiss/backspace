import fs from 'node:fs';
import path from 'node:path';
import sharp from 'sharp';

/**
 * Lossless metadata stripping for uploaded JPEGs.
 *
 * A phone photo carries EXIF that its sender rarely means to publish: GPS
 * position, capture time, device model and serial. Re-encoding with sharp
 * would drop it, at the cost of a second lossy compression. Instead this
 * rewrites the file's segment list and copies the compressed image data byte
 * for byte, so the pixels are exactly the uploaded ones.
 *
 * Kept: every segment the decoder needs (quantisation and Huffman tables,
 * frame and scan headers, restart interval), APP0 (JFIF), APP2 ICC_PROFILE
 * chunks (colour: dropping a Display P3 profile shifts an iPhone photo's
 * colours) and APP14 Adobe (colour transform of CMYK/YCCK files). The EXIF
 * `Orientation` tag survives in a minimal EXIF block of its own, because the
 * pixels are not rotated: browsers apply the tag to display the photo upright.
 *
 * Dropped: APP1 (EXIF, XMP), every other APPn (IPTC, MPF, maker data), COM
 * comments, and anything after the end-of-image marker (embedded secondary
 * images such as HDR gain maps, motion-photo videos and their own metadata).
 * Such a photo stays the same picture, without its HDR boost or motion clip.
 */

const MARKER_SOI = 0xd8;
const MARKER_EOI = 0xd9;
const MARKER_SOS = 0xda;
const MARKER_APP0 = 0xe0;
const MARKER_APP1 = 0xe1;
const MARKER_APP2 = 0xe2;
const MARKER_APP14 = 0xee;
const MARKER_APP15 = 0xef;
const MARKER_COM = 0xfe;
const MARKER_TEM = 0x01;
const MARKER_RST0 = 0xd0;
const MARKER_RST7 = 0xd7;

const ICC_SIGNATURE = Buffer.from('ICC_PROFILE\0', 'latin1');
const ADOBE_SIGNATURE = Buffer.from('Adobe', 'latin1');

/** Whether `marker` stands alone, with no length field after it. */
function isStandalone(marker: number): boolean {
  return marker === MARKER_TEM || (marker >= MARKER_RST0 && marker <= MARKER_RST7);
}

function payloadStartsWith(segment: Buffer, signature: Buffer): boolean {
  // segment = FF, marker, 2-byte length, payload
  return segment.length >= 4 + signature.length
    && segment.subarray(4, 4 + signature.length).equals(signature);
}

/** Whether a header segment (marker + length + payload) is kept. */
function keepSegment(marker: number, segment: Buffer): boolean {
  if (marker === MARKER_APP0) return true;
  if (marker === MARKER_APP2) return payloadStartsWith(segment, ICC_SIGNATURE);
  if (marker === MARKER_APP14) return payloadStartsWith(segment, ADOBE_SIGNATURE);
  if (marker >= MARKER_APP1 && marker <= MARKER_APP15) return false;
  if (marker === MARKER_COM) return false;
  return true;
}

/**
 * An APP1 EXIF segment holding only IFD0 with a single `Orientation` (0x0112)
 * SHORT entry, big-endian TIFF.
 */
export function minimalOrientationExif(orientation: number): Buffer {
  const body = Buffer.alloc(6 + 8 + 2 + 12 + 4);
  let o = 0;
  o += body.write('Exif\0\0', o, 'latin1');
  o += body.write('MM', o, 'latin1');
  o = body.writeUInt16BE(0x002a, o);
  o = body.writeUInt32BE(8, o); // IFD0 right after the 8-byte TIFF header
  o = body.writeUInt16BE(1, o); // one entry
  o = body.writeUInt16BE(0x0112, o); // Orientation
  o = body.writeUInt16BE(3, o); // SHORT
  o = body.writeUInt32BE(1, o); // count
  o = body.writeUInt16BE(orientation, o); // value, left-justified in 4 bytes
  o = body.writeUInt16BE(0, o);
  body.writeUInt32BE(0, o); // no next IFD
  const header = Buffer.from([0xff, MARKER_APP1, 0, 0]);
  header.writeUInt16BE(body.length + 2, 2);
  return Buffer.concat([header, body]);
}

/**
 * Index of the marker that ends the entropy-coded data starting at `from`:
 * the first 0xFF not followed by a stuffed 0x00, a restart marker or another
 * 0xFF fill byte. -1 when the data runs to the end of the buffer.
 */
function endOfScanData(input: Buffer, from: number): number {
  for (let i = input.indexOf(0xff, from); i !== -1 && i + 1 < input.length; i = input.indexOf(0xff, i + 1)) {
    const next = input[i + 1] ?? 0;
    if (next === 0x00 || next === 0xff || (next >= MARKER_RST0 && next <= MARKER_RST7)) continue;
    return i;
  }
  return -1;
}

/**
 * Rewrite a JPEG without its metadata (see the module comment for what is
 * kept). `orientation` is the file's EXIF Orientation value; 2–8 are kept in
 * a minimal EXIF block, anything else (1, absent) writes none.
 *
 * Returns null when the input is not a complete, well-formed JPEG (the caller
 * then keeps the file as uploaded) or when nothing would be removed.
 */
export function stripJpegMetadata(input: Buffer, orientation: number | undefined): Buffer | null {
  if (input.length < 4 || input[0] !== 0xff || input[1] !== MARKER_SOI) return null;

  const exif = orientation !== undefined && orientation >= 2 && orientation <= 8
    ? minimalOrientationExif(orientation)
    : null;
  const out: Buffer[] = [input.subarray(0, 2)];
  let exifWritten = exif === null;
  let removed = false;
  let pos = 2;

  while (pos < input.length) {
    if (input[pos] !== 0xff) return null;
    const segmentStart = pos;
    while (pos < input.length && input[pos] === 0xff) pos++; // fill bytes
    if (pos >= input.length) return null;
    const marker = input[pos] ?? 0;
    pos++;

    if (marker === MARKER_EOI) {
      out.push(Buffer.from([0xff, MARKER_EOI]));
      if (pos < input.length) removed = true; // trailing data after the image
      if (!removed) return null;
      return Buffer.concat(out);
    }
    if (isStandalone(marker)) {
      out.push(Buffer.from([0xff, marker]));
      continue;
    }
    if (pos + 2 > input.length) return null;
    const length = input.readUInt16BE(pos);
    if (length < 2 || pos + length > input.length) return null;
    // Drop fill bytes before the marker: the rewritten file has none.
    const segment = Buffer.concat([Buffer.from([0xff, marker]), input.subarray(pos, pos + length)]);
    pos += length;

    if (!keepSegment(marker, segment)) {
      removed = true;
      continue;
    }
    if (!exifWritten && marker !== MARKER_APP0 && exif) {
      // After a leading JFIF APP0, before everything else.
      out.push(exif);
      exifWritten = true;
    }
    out.push(segment);
    if (segmentStart !== pos - length - 2) removed = true; // fill bytes dropped

    if (marker === MARKER_SOS) {
      const end = endOfScanData(input, pos);
      if (end === -1) return null; // truncated: no end-of-image marker
      out.push(input.subarray(pos, end));
      pos = end;
    }
  }
  return null; // ran out of bytes before the end-of-image marker
}

/**
 * Strip metadata from a JPEG file in place (see `stripJpegMetadata`). Writes
 * a sibling temp file then renames it over the original. Non-fatal: on any
 * failure the file is left as uploaded. Returns whether the file changed.
 */
export async function stripJpegFileMetadata(filepath: string): Promise<boolean> {
  const tmpPath = `${filepath}.strip.tmp`;
  try {
    const input = await fs.promises.readFile(filepath);
    const { orientation } = await sharp(input).metadata();
    const output = stripJpegMetadata(input, orientation);
    if (!output) return false;
    await fs.promises.writeFile(tmpPath, output);
    await fs.promises.rename(tmpPath, filepath);
    return true;
  } catch (err) {
    console.error('JPEG metadata strip failed (non-fatal) for %s:', path.basename(filepath), err);
    try { fs.unlinkSync(tmpPath); } catch { /* ignore */ }
    return false;
  }
}
