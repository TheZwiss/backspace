import { describe, it, expect } from 'vitest';
import {
  CHAT_MIN_WIDTH,
  leftPanelMaxFor,
  resolveLeftPanelWidth,
  resolveRightPanelWidth,
  rightPanelMaxFor,
} from './panelBudget';
import {
  LEFT_PANEL_DEFAULT_WIDTH,
  LEFT_PANEL_MAX_WIDTH,
  LEFT_PANEL_MIN_WIDTH,
} from './leftPanelResize';
import {
  RIGHT_PANEL_DEFAULT_WIDTH,
  RIGHT_PANEL_MAX_WIDTH,
  RIGHT_PANEL_MIN_WIDTH,
} from './rightPanelResize';

// The two columns share one budget so the chat keeps CHAT_MIN_WIDTH at every
// window width: saved preferences render whole while the window is wide
// enough, and shrink (never below the column minima) while it is narrow.

describe('rightPanelMaxFor', () => {
  it('keeps the static maximum when the window leaves room for it', () => {
    // 1920 - 312 - 320 = 1288 > 420: the static maximum applies.
    expect(rightPanelMaxFor(1920, LEFT_PANEL_DEFAULT_WIDTH)).toBe(RIGHT_PANEL_MAX_WIDTH);
  });

  it('shrinks to the room the window leaves', () => {
    // 1024 - 312 - 320 = 392 < 420.
    expect(rightPanelMaxFor(1024, LEFT_PANEL_DEFAULT_WIDTH)).toBe(392);
    // 800 - 492 - 320 = -12: below the minimum, so the minimum wins.
    expect(rightPanelMaxFor(800, LEFT_PANEL_MAX_WIDTH)).toBe(RIGHT_PANEL_MIN_WIDTH);
  });

  it('never drops below the column minimum', () => {
    expect(rightPanelMaxFor(0, 0)).toBe(RIGHT_PANEL_MIN_WIDTH);
  });
});

describe('leftPanelMaxFor', () => {
  it('keeps the static maximum when the window leaves room for it', () => {
    expect(leftPanelMaxFor(1920, RIGHT_PANEL_DEFAULT_WIDTH)).toBe(LEFT_PANEL_MAX_WIDTH);
  });

  it('shrinks to the room the window leaves next to the rendered right column', () => {
    // 1024 - 240 - 320 = 464 < 492.
    expect(leftPanelMaxFor(1024, RIGHT_PANEL_DEFAULT_WIDTH)).toBe(464);
    expect(leftPanelMaxFor(800, 180)).toBe(300);
  });

  it('never drops below the column minimum', () => {
    expect(leftPanelMaxFor(0, 0)).toBe(LEFT_PANEL_MIN_WIDTH);
  });
});

describe('resolveRightPanelWidth', () => {
  it('renders the saved width when it fits', () => {
    expect(resolveRightPanelWidth(1920, LEFT_PANEL_DEFAULT_WIDTH, 420)).toBe(420);
    expect(resolveRightPanelWidth(1024, LEFT_PANEL_DEFAULT_WIDTH, RIGHT_PANEL_DEFAULT_WIDTH)).toBe(RIGHT_PANEL_DEFAULT_WIDTH);
  });

  it('shrinks a saved width the window cannot show, never below the minimum', () => {
    // 1024 - 312 - 320 = 392.
    expect(resolveRightPanelWidth(1024, LEFT_PANEL_DEFAULT_WIDTH, RIGHT_PANEL_MAX_WIDTH)).toBe(392);
    // No room at all: the minimum.
    expect(resolveRightPanelWidth(800, LEFT_PANEL_MAX_WIDTH, RIGHT_PANEL_MAX_WIDTH)).toBe(RIGHT_PANEL_MIN_WIDTH);
  });

  it('is deterministic: the result only depends on the inputs', () => {
    const a = resolveRightPanelWidth(900, 400, 420);
    const b = resolveRightPanelWidth(900, 400, 420);
    expect(a).toBe(b);
  });
});

describe('resolveLeftPanelWidth', () => {
  it('renders the saved width when it fits next to the rendered right column', () => {
    expect(resolveLeftPanelWidth(1920, RIGHT_PANEL_DEFAULT_WIDTH, LEFT_PANEL_DEFAULT_WIDTH)).toBe(LEFT_PANEL_DEFAULT_WIDTH);
    // 1024 - 240 - 320 = 464 >= 400.
    expect(resolveLeftPanelWidth(1024, RIGHT_PANEL_DEFAULT_WIDTH, 400)).toBe(400);
  });

  it('shrinks a saved width the window cannot show, never below the minimum', () => {
    // 1024 - 392 - 320 = 312 (a 420px right column shrinks first, then the
    // left column is resolved against the rendered 392).
    expect(resolveLeftPanelWidth(1024, 392, LEFT_PANEL_MAX_WIDTH)).toBe(312);
    expect(resolveLeftPanelWidth(800, 180, LEFT_PANEL_MAX_WIDTH)).toBe(300);
  });
});

describe('the budget keeps the chat alive at every desktop width', () => {
  // The worst case: both columns saved at their static maxima on the narrowest
  // desktop window. The budget must shrink both columns so the chat keeps its
  // minimum, and the column minima themselves must fit the desktop breakpoint.
  it('honours both column minima plus the chat minimum at the 768px breakpoint', () => {
    expect(LEFT_PANEL_MIN_WIDTH + RIGHT_PANEL_MIN_WIDTH + CHAT_MIN_WIDTH).toBeLessThanOrEqual(768);
  });

  it('leaves the chat its minimum when both columns are saved at their maxima', () => {
    const shellWidth = 768;
    const effRight = resolveRightPanelWidth(shellWidth, LEFT_PANEL_MAX_WIDTH, RIGHT_PANEL_MAX_WIDTH);
    const effLeft = resolveLeftPanelWidth(shellWidth, effRight, LEFT_PANEL_MAX_WIDTH);
    expect(shellWidth - effLeft - effRight).toBeGreaterThanOrEqual(CHAT_MIN_WIDTH);
    expect(effRight).toBe(RIGHT_PANEL_MIN_WIDTH);
    expect(effLeft).toBe(LEFT_PANEL_MIN_WIDTH + (shellWidth - LEFT_PANEL_MIN_WIDTH - RIGHT_PANEL_MIN_WIDTH - CHAT_MIN_WIDTH));
  });

  it('brings the saved preferences back whole on a wide window', () => {
    const shellWidth = 2560;
    expect(resolveRightPanelWidth(shellWidth, LEFT_PANEL_MAX_WIDTH, RIGHT_PANEL_MAX_WIDTH)).toBe(RIGHT_PANEL_MAX_WIDTH);
    expect(resolveLeftPanelWidth(shellWidth, RIGHT_PANEL_MAX_WIDTH, LEFT_PANEL_MAX_WIDTH)).toBe(LEFT_PANEL_MAX_WIDTH);
  });
});