import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { VoiceJoinConfirmDialog } from './VoiceJoinConfirmDialog';
import { useSpaceStore } from '../../stores/spaceStore';
import { useVoiceStore } from '../../stores/voiceStore';

// AudioManager loads an AudioWorklet module that jsdom cannot evaluate.
vi.mock('../../audio/AudioManager', () => ({
  AudioManager: { getInstance: () => ({}) },
}));

const channels = [
  { id: 'voice-1', name: 'Lounge', type: 'voice' },
  { id: 'voice-2', name: 'Gaming', type: 'voice' },
];

beforeEach(() => {
  useSpaceStore.setState({ channels } as never);
  useVoiceStore.setState({ currentVoiceChannelId: null, activeDmCall: null });
});

afterEach(() => {
  useSpaceStore.setState(useSpaceStore.getInitialState(), true);
  useVoiceStore.setState(useVoiceStore.getInitialState(), true);
});

function renderDialog(channelId: string | null) {
  const onConfirm = vi.fn();
  const onCancel = vi.fn();
  const view = render(<VoiceJoinConfirmDialog channelId={channelId} onConfirm={onConfirm} onCancel={onCancel} />);
  return { onConfirm, onCancel, view };
}

describe('VoiceJoinConfirmDialog', () => {
  it('renders nothing without a channel', () => {
    const { onCancel } = renderDialog(null);
    expect(screen.queryByRole('heading')).toBeNull();
    expect(onCancel).not.toHaveBeenCalled();
  });

  it('names the channel and joins on confirm', () => {
    const { onConfirm } = renderDialog('voice-1');

    expect(screen.getByText('Join Lounge?')).toBeTruthy();
    expect(screen.getByText("You'll be connected to this voice channel.")).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: 'Join' }));
    expect(onConfirm).toHaveBeenCalledTimes(1);
  });

  it('cancels from the cancel button', () => {
    const { onCancel, onConfirm } = renderDialog('voice-1');

    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(onCancel).toHaveBeenCalledTimes(1);
    expect(onConfirm).not.toHaveBeenCalled();
  });

  it.each([
    ['in the same space', 'voice-2'],
    ['in another space', 'elsewhere'],
  ])('says the current voice channel will be left when it is %s', (_where, current) => {
    useVoiceStore.setState({ currentVoiceChannelId: current });
    renderDialog('voice-1');

    expect(screen.getByText("You'll leave your current voice channel and connect to this one.")).toBeTruthy();
    expect(screen.queryByText('Gaming')).toBeNull();
  });

  it('says a DM call will be left', () => {
    useVoiceStore.setState({ activeDmCall: { dmChannelId: 'dm-1' } as never });
    renderDialog('voice-1');

    expect(screen.getByText("You'll leave your current call and connect to this voice channel.")).toBeTruthy();
  });

  it('closes when the channel disappears', () => {
    const { onCancel } = renderDialog('voice-gone');
    expect(onCancel).toHaveBeenCalledTimes(1);
  });
});
