import { isElectron } from './platform';

export interface NotificationOptions {
  channelId?: string;
  spaceId?: string;
  userId?: string;
}

const clicks = new EventTarget();

/** One subscription per mounted controller, including older desktop bridges. */
export function onNotificationClick(callback: (options: NotificationOptions) => void): () => void {
  const handler = (event: Event) => callback((event as CustomEvent<NotificationOptions>).detail);
  clicks.addEventListener('click', handler);
  const unsubscribe = window.backspace?.onNotificationClick?.(callback);
  return () => {
    clicks.removeEventListener('click', handler);
    unsubscribe?.();
  };
}

export function sendNotification(title: string, body: string, options?: NotificationOptions): void {
  if (isElectron()) {
    window.backspace!.showNotification(title, body, options);
  } else if ('Notification' in window && Notification.permission === 'granted') {
    const notification = new Notification(title, { body, icon: '/icons/icon-192.png' });
    notification.onclick = () => {
      window.focus();
      notification.close();
      if (options) clicks.dispatchEvent(new CustomEvent('click', { detail: options }));
    };
  }
}

export type TestNotificationResult = 'shown' | 'not-allowed' | 'failed';

/**
 * Raise a notification now, whatever the focus, to check this device shows
 * them (the settings panel's test button). In a browser it goes through a
 * push worker registration when there is one, the way pushes are shown, and
 * falls back to the page's `Notification`, which some browsers refuse
 * (Chrome on Android). 'shown' means the browser accepted it; the system can
 * still hide it (the OS's own notification settings for the browser).
 */
export async function showTestNotification(title: string, body: string): Promise<TestNotificationResult> {
  if (isElectron()) {
    window.backspace?.showNotification(title, body);
    return 'shown';
  }
  if (!('Notification' in window) || Notification.permission !== 'granted') return 'not-allowed';
  const options = { body, icon: '/icons/icon-192.png', tag: 'backspace-test' };
  try {
    const registrations = 'serviceWorker' in navigator ? await navigator.serviceWorker.getRegistrations() : [];
    const pushWorker = registrations.find((registration) =>
      registration.active && new URL(registration.scope).pathname.startsWith('/__push/'));
    if (pushWorker) {
      await pushWorker.showNotification(title, options);
      return 'shown';
    }
  } catch {
    // Fall back to the page's own notification below.
  }
  try {
    const notification = new Notification(title, options);
    notification.onclick = () => {
      window.focus();
      notification.close();
    };
    return 'shown';
  } catch {
    return 'failed';
  }
}

export function requestNotificationPermission(): Promise<boolean> {
  if (isElectron()) return Promise.resolve(true);
  if (!('Notification' in window)) return Promise.resolve(false);
  return Notification.requestPermission().then((p) => p === 'granted');
}

/**
 * Show `count` on the app icon: the dock or taskbar in the desktop app, the
 * installed web app's icon where the browser supports the Badging API. Zero
 * clears it.
 */
export function updateBadgeCount(count: number): void {
  if (isElectron()) {
    // Optional: a desktop build older than the badge has no such bridge method.
    window.backspace?.setBadgeCount?.(count);
    return;
  }
  if (typeof navigator === 'undefined' || !('setAppBadge' in navigator)) return;
  const done = count > 0 ? navigator.setAppBadge(count) : navigator.clearAppBadge();
  // Refused outside an installed app on some browsers; the badge is optional.
  done.catch(() => undefined);
}
