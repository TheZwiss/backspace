import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useVoiceStore } from './voiceStore';
import { EMPTY_ARRANGEMENT } from '../utils/tileArrangement';

// AudioManager loads an AudioWorklet module that jsdom cannot evaluate.
vi.mock('../audio/AudioManager', () => ({
  AudioManager: { getInstance: () => ({}) },
}));

const arrangement = { tileOrder: ['bob', 'ada'], stagedTiles: ['bob'] };

beforeEach(() => {
  useVoiceStore.setState({ currentVoiceChannelId: 'voice-1' });
  useVoiceStore.getState().setVoiceLayout('stage-side');
  useVoiceStore.getState().setTileArrangement(arrangement);
});

afterEach(() => {
  localStorage.removeItem('backspace-voice-settings');
  useVoiceStore.setState(useVoiceStore.getInitialState(), true);
});

describe('voiceStore tile arrangement', () => {
  it('starts on the stage', () => {
    expect(useVoiceStore.getInitialState().voiceLayout).toBe('stage');
  });

  it('remembers the layout but not the arrangement across sessions', () => {
    const { state } = JSON.parse(localStorage.getItem('backspace-voice-settings') ?? '{}');
    expect(state.voiceLayout).toBe('stage-side');
    expect(state).not.toHaveProperty('tileArrangement');
  });

  it.each([
    ['leaving', () => useVoiceStore.getState().leaveVoice()],
    ['a forced disconnect', () => useVoiceStore.getState().handleForceDisconnect()],
    ['another channel', () => useVoiceStore.getState().setCurrentVoiceChannel('voice-2')],
    ['a DM call', () => useVoiceStore.getState().setActiveDmCall({ dmChannelId: 'dm-1', federatedCallId: null, callOrigin: null, livekit: null })],
  ])('forgets the arrangement on %s and keeps the layout', (_name, end) => {
    end();
    expect(useVoiceStore.getState().tileArrangement).toEqual(EMPTY_ARRANGEMENT);
    expect(useVoiceStore.getState().voiceLayout).toBe('stage-side');
  });

  it('keeps the arrangement when the same channel is set again', () => {
    useVoiceStore.getState().setCurrentVoiceChannel('voice-1');
    expect(useVoiceStore.getState().tileArrangement).toEqual(arrangement);
  });
});
