import { afterEach, describe, expect, it, vi } from 'vitest';
import { useVoiceStore } from './voiceStore';
import { NOTHING_HIDDEN } from '../utils/ownView';

// AudioManager loads an AudioWorklet module that jsdom cannot evaluate.
vi.mock('../audio/AudioManager', () => ({
  AudioManager: { getInstance: () => ({}) },
}));

const STORAGE_KEY = 'backspace-voice-settings';
const HIDDEN = { tile: true, screen: true };
const DM_CALL = { dmChannelId: 'dm-1', federatedCallId: null, callOrigin: null, livekit: null };

afterEach(() => {
  localStorage.removeItem(STORAGE_KEY);
  useVoiceStore.setState(useVoiceStore.getInitialState(), true);
});

function stored(): Record<string, unknown> {
  return (JSON.parse(localStorage.getItem(STORAGE_KEY) ?? '{}') as { state: Record<string, unknown> }).state;
}

const LEAVES: [string, () => void][] = [
  ['leaving a channel', () => useVoiceStore.getState().leaveVoice()],
  ['a forced disconnect', () => useVoiceStore.getState().handleForceDisconnect()],
  ['hanging up a DM call', () => {
    useVoiceStore.getState().setActiveDmCall(DM_CALL);
    useVoiceStore.getState().setActiveDmCall(null);
  }],
  ['logging out', () => useVoiceStore.getState().resetSession()],
];

describe('voiceStore own view', () => {
  it.each(LEAVES)('is cleared by %s', (_name, leave) => {
    useVoiceStore.getState().setOwnViewHidden(HIDDEN);
    leave();
    expect(useVoiceStore.getState().ownViewHidden).toEqual(NOTHING_HIDDEN);
  });

  it.each(LEAVES)('survives %s when remembered', (_name, leave) => {
    useVoiceStore.getState().setOwnViewHidden(HIDDEN);
    useVoiceStore.getState().setOwnViewRemembered(true);
    leave();
    expect(useVoiceStore.getState().ownViewHidden).toEqual(HIDDEN);
  });

  it('is kept when moving between channels', () => {
    useVoiceStore.getState().setCurrentVoiceChannel('voice-1');
    useVoiceStore.getState().setOwnViewHidden(HIDDEN);
    // A moderator move clears the channel before joining the new one, and the
    // DM teardown may run with no DM call left.
    useVoiceStore.getState().setCurrentVoiceChannel(null);
    useVoiceStore.getState().setCurrentVoiceChannel('voice-2');
    useVoiceStore.getState().setActiveDmCall(null);
    expect(useVoiceStore.getState().ownViewHidden).toEqual(HIDDEN);
  });

  it('is written to storage only when remembered', () => {
    useVoiceStore.getState().setOwnViewHidden(HIDDEN);
    expect(stored().ownViewHidden).toEqual(NOTHING_HIDDEN);

    useVoiceStore.getState().setOwnViewRemembered(true);
    expect(stored()).toMatchObject({ ownViewHidden: HIDDEN, ownViewRemembered: true });

    useVoiceStore.getState().setOwnViewRemembered(false);
    expect(stored().ownViewHidden).toEqual(NOTHING_HIDDEN);
  });

  it('starts with nothing hidden when a stored state predates the keys', async () => {
    const version = useVoiceStore.persist.getOptions().version;
    localStorage.setItem(STORAGE_KEY, JSON.stringify({ state: { pipEnabled: false }, version }));
    await useVoiceStore.persist.rehydrate();

    expect(useVoiceStore.getState().pipEnabled).toBe(false);
    expect(useVoiceStore.getState().ownViewHidden).toEqual(NOTHING_HIDDEN);
    expect(useVoiceStore.getState().ownViewRemembered).toBe(false);
  });
});
