import { useCallback, useEffect, useRef, useState } from 'react';
import type React from 'react';
import { useVoiceStore, clampVoiceJoinClickDelay } from '../stores/voiceStore';

export interface VoiceChannelClick {
  /** The voice channel whose join confirmation is showing, or null. */
  confirmChannelId: string | null;
  /** Click handler for a voice channel row. */
  handleClick: (channelId: string, event: React.MouseEvent) => void;
  /** Join the channel awaiting confirmation and close the confirmation. */
  confirm: () => void;
  /** Close the confirmation without joining. */
  cancel: () => void;
}

/**
 * Click behaviour of a voice channel row in the desktop sidebar.
 *
 * With `voiceJoinConfirmEnabled` on, a single click asks for confirmation and
 * a double click joins at once. The browser cannot say whether a click is the
 * first half of a double click, so a first click waits `voiceJoinClickDelayMs`
 * for a second one on the same channel before opening the confirmation. The
 * window is the user's setting because the OS double-click interval is not
 * exposed to the page.
 *
 * `join` runs inside the click that decides it (the double click's second
 * click, or the confirm button), never from the timer: `joinVoiceChannel`
 * pre-arms the microphone and connects LiveKit within the user gesture.
 *
 * Clicking the channel the user is already live in only navigates to it (that
 * is `join`'s job too), so it never asks. With the setting off every click
 * joins at once, as before the setting existed.
 */
export function useVoiceChannelClick(join: (channelId: string) => void): VoiceChannelClick {
  const [confirmChannelId, setConfirmChannelId] = useState<string | null>(null);
  const pendingRef = useRef<{ channelId: string; timer: ReturnType<typeof setTimeout> } | null>(null);

  const clearPending = useCallback(() => {
    if (pendingRef.current) {
      clearTimeout(pendingRef.current.timer);
      pendingRef.current = null;
    }
  }, []);

  useEffect(() => clearPending, [clearPending]);

  const handleClick = useCallback((channelId: string, event: React.MouseEvent) => {
    const {
      voiceJoinConfirmEnabled, voiceJoinClickDelayMs, currentVoiceChannelId, voiceConnectionStatus,
    } = useVoiceStore.getState();
    const pending = pendingRef.current;
    clearPending();

    // Live in this channel already: a dropped session (status 'disconnected')
    // is a rejoin, so it asks like any other join.
    const alreadyLive = currentVoiceChannelId === channelId && voiceConnectionStatus !== 'disconnected';
    if (!voiceJoinConfirmEnabled || alreadyLive) {
      join(channelId);
      return;
    }

    // Second click on the same channel inside the window: a double click.
    if (pending?.channelId === channelId) {
      join(channelId);
      return;
    }

    // Keyboard activation (Enter/Space) reports detail 0 and has no second
    // click to wait for.
    if (event.detail === 0) {
      setConfirmChannelId(channelId);
      return;
    }

    const timer = setTimeout(() => {
      pendingRef.current = null;
      setConfirmChannelId(channelId);
    }, clampVoiceJoinClickDelay(voiceJoinClickDelayMs));
    pendingRef.current = { channelId, timer };
  }, [join, clearPending]);

  const confirm = useCallback(() => {
    const channelId = confirmChannelId;
    setConfirmChannelId(null);
    if (channelId) join(channelId);
  }, [confirmChannelId, join]);

  const cancel = useCallback(() => {
    setConfirmChannelId(null);
  }, []);

  return { confirmChannelId, handleClick, confirm, cancel };
}
