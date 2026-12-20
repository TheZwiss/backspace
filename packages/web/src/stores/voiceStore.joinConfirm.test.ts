import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  useVoiceStore,
  clampVoiceJoinClickDelay,
  VOICE_JOIN_CLICK_DELAY_DEFAULT_MS,
  VOICE_JOIN_CLICK_DELAY_MAX_MS,
  VOICE_JOIN_CLICK_DELAY_MIN_MS,
} from './voiceStore';

// AudioManager loads an AudioWorklet module that jsdom cannot evaluate.
vi.mock('../audio/AudioManager', () => ({
  AudioManager: { getInstance: () => ({}) },
}));

const STORAGE_KEY = 'backspace-voice-settings';

afterEach(() => {
  localStorage.removeItem(STORAGE_KEY);
  useVoiceStore.setState(useVoiceStore.getInitialState(), true);
});

function storedState(): Record<string, unknown> {
  const raw = localStorage.getItem(STORAGE_KEY);
  if (raw === null) throw new Error('voice settings were not persisted');
  const parsed: unknown = JSON.parse(raw);
  if (typeof parsed !== 'object' || parsed === null || !('state' in parsed)) {
    throw new Error('unexpected persisted shape');
  }
  return (parsed as { state: Record<string, unknown> }).state;
}

async function rehydrateWith(state: Record<string, unknown>): Promise<void> {
  const version = useVoiceStore.persist.getOptions().version;
  localStorage.setItem(STORAGE_KEY, JSON.stringify({ state, version }));
  await useVoiceStore.persist.rehydrate();
}

describe('clampVoiceJoinClickDelay', () => {
  it('keeps a value inside the bounds, rounded', () => {
    expect(clampVoiceJoinClickDelay(300)).toBe(300);
    expect(clampVoiceJoinClickDelay(312.6)).toBe(313);
  });

  it('clamps values outside the bounds', () => {
    expect(clampVoiceJoinClickDelay(0)).toBe(VOICE_JOIN_CLICK_DELAY_MIN_MS);
    expect(clampVoiceJoinClickDelay(60_000)).toBe(VOICE_JOIN_CLICK_DELAY_MAX_MS);
  });

  it('falls back to the default for anything not a finite number', () => {
    expect(clampVoiceJoinClickDelay(Number.NaN)).toBe(VOICE_JOIN_CLICK_DELAY_DEFAULT_MS);
    expect(clampVoiceJoinClickDelay(Number.POSITIVE_INFINITY)).toBe(VOICE_JOIN_CLICK_DELAY_DEFAULT_MS);
    expect(clampVoiceJoinClickDelay('500')).toBe(VOICE_JOIN_CLICK_DELAY_DEFAULT_MS);
    expect(clampVoiceJoinClickDelay(null)).toBe(VOICE_JOIN_CLICK_DELAY_DEFAULT_MS);
  });
});

describe('voiceStore voice join confirmation preferences', () => {
  it('defaults to asking, with a 250 ms click window', () => {
    const initial = useVoiceStore.getInitialState();
    expect(initial.voiceJoinConfirmEnabled).toBe(true);
    expect(initial.voiceJoinClickDelayMs).toBe(250);
  });

  it('writes both preferences to storage', () => {
    useVoiceStore.getState().setVoiceJoinConfirmEnabled(false);
    useVoiceStore.getState().setVoiceJoinClickDelayMs(400);
    expect(storedState().voiceJoinConfirmEnabled).toBe(false);
    expect(storedState().voiceJoinClickDelayMs).toBe(400);
  });

  it('clamps the click window on write', () => {
    useVoiceStore.getState().setVoiceJoinClickDelayMs(5);
    expect(useVoiceStore.getState().voiceJoinClickDelayMs).toBe(VOICE_JOIN_CLICK_DELAY_MIN_MS);
  });

  it('keeps the defaults when a stored state predates the keys', async () => {
    await rehydrateWith({ messageSoundAllChannels: true });
    const state = useVoiceStore.getState();
    // The stored value was applied, so the rehydrate did run.
    expect(state.messageSoundAllChannels).toBe(true);
    expect(state.voiceJoinConfirmEnabled).toBe(true);
    expect(state.voiceJoinClickDelayMs).toBe(VOICE_JOIN_CLICK_DELAY_DEFAULT_MS);
  });

  it('restores stored preferences', async () => {
    await rehydrateWith({ voiceJoinConfirmEnabled: false, voiceJoinClickDelayMs: 600 });
    expect(useVoiceStore.getState().voiceJoinConfirmEnabled).toBe(false);
    expect(useVoiceStore.getState().voiceJoinClickDelayMs).toBe(600);
  });

  it('repairs corrupted stored values', async () => {
    await rehydrateWith({ voiceJoinConfirmEnabled: 'yes', voiceJoinClickDelayMs: -20 });
    expect(useVoiceStore.getState().voiceJoinConfirmEnabled).toBe(true);
    expect(useVoiceStore.getState().voiceJoinClickDelayMs).toBe(VOICE_JOIN_CLICK_DELAY_MIN_MS);
  });
});
