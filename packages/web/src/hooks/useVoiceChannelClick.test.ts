import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, renderHook } from '@testing-library/react';
import type React from 'react';
import { useVoiceChannelClick } from './useVoiceChannelClick';
import { useVoiceStore } from '../stores/voiceStore';

// AudioManager loads an AudioWorklet module that jsdom cannot evaluate.
vi.mock('../audio/AudioManager', () => ({
  AudioManager: { getInstance: () => ({}) },
}));

/** A mouse click reports its click count in `detail`; keyboard activation reports 0. */
function click(detail = 1): React.MouseEvent {
  return { detail } as React.MouseEvent;
}

function setup() {
  const join = vi.fn<(channelId: string) => void>();
  const hook = renderHook(() => useVoiceChannelClick(join));
  return { join, hook };
}

beforeEach(() => {
  vi.useFakeTimers();
  useVoiceStore.setState({
    voiceJoinConfirmEnabled: true,
    voiceJoinClickDelayMs: 250,
    currentVoiceChannelId: null,
    voiceConnectionStatus: 'disconnected',
  });
});

afterEach(() => {
  vi.useRealTimers();
  useVoiceStore.setState(useVoiceStore.getInitialState(), true);
});

describe('useVoiceChannelClick', () => {
  it('asks for confirmation once the click window has passed', () => {
    const { join, hook } = setup();

    act(() => hook.result.current.handleClick('voice-1', click()));
    act(() => { vi.advanceTimersByTime(249); });
    expect(hook.result.current.confirmChannelId).toBeNull();

    act(() => { vi.advanceTimersByTime(1); });
    expect(hook.result.current.confirmChannelId).toBe('voice-1');
    expect(join).not.toHaveBeenCalled();
  });

  it('joins at once on a double click, without asking', () => {
    const { join, hook } = setup();

    act(() => hook.result.current.handleClick('voice-1', click(1)));
    act(() => { vi.advanceTimersByTime(120); });
    act(() => hook.result.current.handleClick('voice-1', click(2)));
    act(() => { vi.advanceTimersByTime(1000); });

    expect(join).toHaveBeenCalledTimes(1);
    expect(join).toHaveBeenCalledWith('voice-1');
    expect(hook.result.current.confirmChannelId).toBeNull();
  });

  it('uses the configured click window', () => {
    useVoiceStore.setState({ voiceJoinClickDelayMs: 600 });
    const { join, hook } = setup();

    act(() => hook.result.current.handleClick('voice-1', click(1)));
    act(() => { vi.advanceTimersByTime(500); });
    expect(hook.result.current.confirmChannelId).toBeNull();
    act(() => hook.result.current.handleClick('voice-1', click(2)));

    expect(join).toHaveBeenCalledWith('voice-1');
    expect(hook.result.current.confirmChannelId).toBeNull();
  });

  it('treats clicks on two different channels as two single clicks', () => {
    const { join, hook } = setup();

    act(() => hook.result.current.handleClick('voice-1', click(1)));
    act(() => { vi.advanceTimersByTime(100); });
    act(() => hook.result.current.handleClick('voice-2', click(1)));
    act(() => { vi.advanceTimersByTime(250); });

    expect(join).not.toHaveBeenCalled();
    expect(hook.result.current.confirmChannelId).toBe('voice-2');
  });

  it('asks at once on keyboard activation', () => {
    const { join, hook } = setup();

    act(() => hook.result.current.handleClick('voice-1', click(0)));

    expect(hook.result.current.confirmChannelId).toBe('voice-1');
    expect(join).not.toHaveBeenCalled();
  });

  it('joins on a single click when the setting is off', () => {
    useVoiceStore.setState({ voiceJoinConfirmEnabled: false });
    const { join, hook } = setup();

    act(() => hook.result.current.handleClick('voice-1', click()));

    expect(join).toHaveBeenCalledWith('voice-1');
    act(() => { vi.advanceTimersByTime(1000); });
    expect(hook.result.current.confirmChannelId).toBeNull();
  });

  it('does not ask for the channel the user is already live in', () => {
    useVoiceStore.setState({ currentVoiceChannelId: 'voice-1', voiceConnectionStatus: 'connected' });
    const { join, hook } = setup();

    act(() => hook.result.current.handleClick('voice-1', click()));

    expect(join).toHaveBeenCalledWith('voice-1');
    expect(hook.result.current.confirmChannelId).toBeNull();
  });

  it('asks before resuming a dropped session in the same channel', () => {
    useVoiceStore.setState({ currentVoiceChannelId: 'voice-1', voiceConnectionStatus: 'disconnected' });
    const { join, hook } = setup();

    act(() => hook.result.current.handleClick('voice-1', click()));
    act(() => { vi.advanceTimersByTime(250); });

    expect(join).not.toHaveBeenCalled();
    expect(hook.result.current.confirmChannelId).toBe('voice-1');
  });

  it('joins the pending channel on confirm and closes', () => {
    const { join, hook } = setup();

    act(() => hook.result.current.handleClick('voice-1', click(0)));
    act(() => hook.result.current.confirm());

    expect(join).toHaveBeenCalledWith('voice-1');
    expect(hook.result.current.confirmChannelId).toBeNull();
  });

  it('closes without joining on cancel', () => {
    const { join, hook } = setup();

    act(() => hook.result.current.handleClick('voice-1', click(0)));
    act(() => hook.result.current.cancel());

    expect(join).not.toHaveBeenCalled();
    expect(hook.result.current.confirmChannelId).toBeNull();
  });

  it('drops a pending click when unmounted', () => {
    const { join, hook } = setup();

    act(() => hook.result.current.handleClick('voice-1', click()));
    hook.unmount();

    expect(vi.getTimerCount()).toBe(0);
    expect(join).not.toHaveBeenCalled();
  });
});
