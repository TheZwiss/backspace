/**
 * The app badge on the taskbar (docs/systems/desktop.md, "App badge").
 *
 * macOS and Linux launchers that support it show a number through
 * `app.setBadgeCount`. On Windows that call does nothing; the taskbar shows
 * an overlay icon instead, so the badge there is a dot drawn here, with the
 * number in the overlay's accessible description.
 */

/** Edge of the overlay bitmap, in pixels. Windows scales it to the taskbar. */
export const BADGE_OVERLAY_SIZE = 16;

/** The notification colour of the design system (`--notification`), as RGB. */
const BADGE_RGB = { r: 253, g: 164, b: 175 } as const;

/**
 * A filled, anti-aliased disc in raw BGRA, premultiplied alpha, for
 * `nativeImage.createFromBitmap`.
 */
export function badgeOverlayBitmap(size = BADGE_OVERLAY_SIZE): Buffer {
  const buffer = Buffer.alloc(size * size * 4);
  const radius = size / 2;
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      // Coverage of the pixel's centre by the disc, softened over one pixel at the edge.
      const distance = Math.hypot(x + 0.5 - radius, y + 0.5 - radius);
      const alpha = Math.max(0, Math.min(1, radius - distance + 0.5));
      const offset = (y * size + x) * 4;
      buffer[offset] = Math.round(BADGE_RGB.b * alpha);
      buffer[offset + 1] = Math.round(BADGE_RGB.g * alpha);
      buffer[offset + 2] = Math.round(BADGE_RGB.r * alpha);
      buffer[offset + 3] = Math.round(255 * alpha);
    }
  }
  return buffer;
}

/** A badge count from the renderer, made safe: a whole number from 0 up. */
export function sanitizeBadgeCount(value: unknown): number {
  if (typeof value !== 'number' || !Number.isFinite(value) || value <= 0) return 0;
  return Math.floor(value);
}

/**
 * Whether a new badge count should flash the taskbar entry: only when it
 * grew (something new arrived) while the window is not focused.
 */
export function shouldFlashForBadge(previous: number, next: number, windowFocused: boolean): boolean {
  return next > previous && !windowFocused;
}
