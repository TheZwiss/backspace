import { isElectron } from '../platform/platform';

/**
 * What the user is looking at right now: whether the app window has their
 * attention, and which channels have their message list on screen. Read at
 * alert time by `messageAlertsUser` (a message in a channel the user is
 * looking at does not alert) and by `NotificationController` (no OS
 * notification while the window has the user's attention). Documented in
 * docs/systems/sounds.md ("Which messages alert").
 */

let focused = true;
let trackers = 0;
let electronHooked = false;

function readDocumentAttention(): boolean {
  if (typeof document === 'undefined') return false;
  return document.visibilityState === 'visible' && document.hasFocus();
}

const onFocus = (): void => { focused = true; };
const onBlur = (): void => { focused = false; };
const onVisibility = (): void => { focused = readDocumentAttention(); };

/**
 * Starts following the window's focus and visibility; returns the function
 * that stops. Reference counted, so every long-lived consumer
 * (NotificationController, SoundController) calls it from an effect and the
 * listeners live exactly while one of them is mounted.
 *
 * The desktop bridge's focus channel has no unsubscribe, so it is hooked once
 * per page; it only writes the flag, which is harmless while nobody tracks.
 */
export function trackWindowAttention(): () => void {
  trackers += 1;
  if (trackers === 1) {
    focused = readDocumentAttention();
    window.addEventListener('focus', onFocus);
    window.addEventListener('blur', onBlur);
    document.addEventListener('visibilitychange', onVisibility);
  }
  if (!electronHooked && isElectron() && window.backspace?.onWindowFocusChange) {
    electronHooked = true;
    window.backspace.onWindowFocusChange((isFocused) => { focused = isFocused; });
  }
  let stopped = false;
  return () => {
    if (stopped) return;
    stopped = true;
    trackers -= 1;
    if (trackers === 0) {
      window.removeEventListener('focus', onFocus);
      window.removeEventListener('blur', onBlur);
      document.removeEventListener('visibilitychange', onVisibility);
    }
  };
}

/**
 * Whether the app window is visible and focused. Without a tracker running it
 * asks the document directly, so it is never answered from a stale flag.
 */
export function hasWindowAttention(): boolean {
  return trackers > 0 ? focused : readDocumentAttention();
}

/** Channel id → number of message lists showing it (main view, voice-channel chat, mobile). */
const channelsOnScreen = new Map<string, number>();

/**
 * Declares that a message list for `channelId` is on screen; returns the
 * function that withdraws it. `MessageList` calls it from an effect keyed on
 * its channel, so the set follows what is mounted rather than
 * `currentChannelId`, which can outlive the view.
 */
export function showChannelOnScreen(channelId: string): () => void {
  channelsOnScreen.set(channelId, (channelsOnScreen.get(channelId) ?? 0) + 1);
  let withdrawn = false;
  return () => {
    if (withdrawn) return;
    withdrawn = true;
    const left = (channelsOnScreen.get(channelId) ?? 1) - 1;
    if (left > 0) channelsOnScreen.set(channelId, left);
    else channelsOnScreen.delete(channelId);
  };
}

/** Whether a message list for the channel is mounted. */
export function isChannelOnScreen(channelId: string): boolean {
  return channelsOnScreen.has(channelId);
}

/**
 * Whether the user is looking at the channel right now: its message list is on
 * screen and the window has their attention. Scroll position does not count:
 * an open channel read further up still counts as seen.
 */
export function isChannelInView(channelId: string): boolean {
  return isChannelOnScreen(channelId) && hasWindowAttention();
}
