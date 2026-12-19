import { describe, it, expect } from 'vitest';
import { BADGE_OVERLAY_SIZE, badgeOverlayBitmap, sanitizeBadgeCount, shouldFlashForBadge } from './badgeOverlay';

describe('badgeOverlayBitmap', () => {
  it('is a BGRA square: opaque in the middle, transparent in the corners', () => {
    const bitmap = badgeOverlayBitmap();
    expect(bitmap.length).toBe(BADGE_OVERLAY_SIZE * BADGE_OVERLAY_SIZE * 4);
    const pixel = (x: number, y: number) => bitmap.subarray((y * BADGE_OVERLAY_SIZE + x) * 4, (y * BADGE_OVERLAY_SIZE + x) * 4 + 4);
    const centre = pixel(BADGE_OVERLAY_SIZE / 2, BADGE_OVERLAY_SIZE / 2);
    expect([...centre]).toEqual([175, 164, 253, 255]);
    expect([...pixel(0, 0)]).toEqual([0, 0, 0, 0]);
  });
});

describe('sanitizeBadgeCount', () => {
  it('keeps whole positive numbers and turns anything else into 0', () => {
    expect(sanitizeBadgeCount(3)).toBe(3);
    expect(sanitizeBadgeCount(2.7)).toBe(2);
    expect(sanitizeBadgeCount(-1)).toBe(0);
    expect(sanitizeBadgeCount(Number.NaN)).toBe(0);
    expect(sanitizeBadgeCount('5')).toBe(0);
  });
});

describe('shouldFlashForBadge', () => {
  it('flashes only when the count rises while the window is not focused', () => {
    expect(shouldFlashForBadge(1, 2, false)).toBe(true);
    expect(shouldFlashForBadge(1, 2, true)).toBe(false);
    expect(shouldFlashForBadge(2, 1, false)).toBe(false);
    expect(shouldFlashForBadge(2, 2, false)).toBe(false);
  });
});
