import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { OwnViewControl } from './OwnViewControl';
import { useVoiceStore } from '../../stores/voiceStore';
import { NOTHING_HIDDEN } from '../../utils/ownView';

vi.mock('../../audio/AudioManager', () => ({
  AudioManager: { getInstance: () => ({}) },
}));

const button = () => screen.getByRole('button', { name: 'My View' });
const option = (name: string) => screen.getByRole('checkbox', { name });

async function openMenu(onMenuOpenChange?: (open: boolean) => void) {
  render(<OwnViewControl className="idle" activeClassName="active" onMenuOpenChange={onMenuOpenChange} />);
  await userEvent.click(button());
}

beforeEach(() => {
  useVoiceStore.setState({
    ownViewHidden: NOTHING_HIDDEN,
    ownViewRemembered: false,
    isScreenSharing: true,
  });
});

describe('OwnViewControl', () => {
  it('toggles each tile on its own', async () => {
    await openMenu();

    await userEvent.click(option('Hide my tile'));
    expect(useVoiceStore.getState().ownViewHidden).toEqual({ tile: true, screen: false });
    await userEvent.click(option('Hide my screen share tile'));
    expect(useVoiceStore.getState().ownViewHidden).toEqual({ tile: true, screen: true });
    await userEvent.click(option('Hide my tile'));
    expect(useVoiceStore.getState().ownViewHidden).toEqual({ tile: false, screen: true });
  });

  it('greys out the screen share while there is none, never the own tile', async () => {
    useVoiceStore.setState({ isScreenSharing: false });
    await openMenu();

    expect(option('Hide my tile')).toBeEnabled();
    expect(option('Hide my screen share tile')).toBeDisabled();
    expect(option('Hide my screen share tile')).toHaveAttribute('title', 'You are not sharing your screen');
    expect(option('Remember for next time')).toBeEnabled();
  });

  it('marks the button only while something is really hidden', () => {
    useVoiceStore.setState({
      ownViewHidden: { tile: false, screen: true },
      isScreenSharing: false,
    });
    const { rerender } = render(<OwnViewControl className="idle" activeClassName="active" />);
    expect(button()).toHaveClass('idle');

    useVoiceStore.setState({ isScreenSharing: true });
    rerender(<OwnViewControl className="idle" activeClassName="active" />);
    expect(button()).toHaveClass('active');
  });

  it('closes on Escape without letting the key reach the fullscreen listener', async () => {
    const onWindowKey = vi.fn();
    window.addEventListener('keydown', onWindowKey);
    const onMenuOpenChange = vi.fn();
    await openMenu(onMenuOpenChange);
    expect(onMenuOpenChange).toHaveBeenLastCalledWith(true);

    await userEvent.keyboard('{Escape}');
    window.removeEventListener('keydown', onWindowKey);

    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(onMenuOpenChange).toHaveBeenLastCalledWith(false);
    expect(onWindowKey).not.toHaveBeenCalled();
    expect(button()).toHaveFocus();
  });
});
