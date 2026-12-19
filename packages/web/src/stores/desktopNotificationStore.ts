import { create } from 'zustand';
import { isElectron } from '../platform/platform';
import { requestNotificationPermission } from '../platform/notifications';

/**
 * Whether this device shows OS notifications (docs/systems/sounds.md,
 * "OS notifications"). A device setting, kept in localStorage: the same
 * account may want them on a phone and not on a shared computer.
 *
 * On by default. The desktop app needs no permission. A browser does, and
 * its prompt must answer a user action: `PushController` asks on the first
 * click or key press in the app while the permission is undecided, and
 * turning the setting on in the panel asks too. With the permission granted,
 * the browser is also subscribed to Web Push where it can (`PushController`,
 * `platform/webPush.ts`). Turning the setting off is remembered per device.
 */

const STORAGE_KEY = 'backspace-desktop-notifications';

export type NotificationPermissionState = NotificationPermission | 'unsupported';

function readPermission(): NotificationPermissionState {
  if (isElectron()) return 'granted';
  if (typeof window === 'undefined' || !('Notification' in window)) return 'unsupported';
  return Notification.permission;
}

function readEnabled(): boolean {
  try {
    const stored = localStorage.getItem(STORAGE_KEY);
    if (stored === '1') return true;
    if (stored === '0') return false;
  } catch {
    // Storage blocked: the default.
  }
  return true;
}

function writeEnabled(enabled: boolean): void {
  try {
    localStorage.setItem(STORAGE_KEY, enabled ? '1' : '0');
  } catch {
    // Storage blocked: the choice lasts for this page.
  }
}

interface DesktopNotificationState {
  /** The user wants OS notifications on this device. */
  enabled: boolean;
  /** The browser's notification permission, read again whenever the page regains focus. */
  permission: NotificationPermissionState;
  /**
   * Turn OS notifications on or off. Turning them on in a browser asks for
   * the permission first and stays off when it is refused. Resolves to the
   * setting it ended in.
   */
  setEnabled: (enabled: boolean) => Promise<boolean>;
  refreshPermission: () => void;
}

export const useDesktopNotificationStore = create<DesktopNotificationState>((set, get) => ({
  enabled: readEnabled(),
  permission: readPermission(),

  setEnabled: async (enabled) => {
    if (!enabled) {
      writeEnabled(false);
      set({ enabled: false });
      return false;
    }
    const granted = await requestNotificationPermission();
    set({ permission: readPermission() });
    if (!granted) return false;
    writeEnabled(true);
    set({ enabled: true });
    return true;
  },

  refreshPermission: () => {
    const permission = readPermission();
    if (permission !== get().permission) set({ permission });
  },
}));

/** Whether an OS notification may be shown now on this device: the setting is on and the permission granted. */
export function osNotificationsEnabled(): boolean {
  const { enabled, permission } = useDesktopNotificationStore.getState();
  return enabled && permission === 'granted';
}
