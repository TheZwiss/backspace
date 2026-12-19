import { useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import { api } from '../api/client';
import i18n from '../i18n';
import { useAuthStore } from '../stores/authStore';
import { useDesktopNotificationStore } from '../stores/desktopNotificationStore';
import { useInstanceStore } from '../stores/instanceStore';
import { isElectron } from '../platform/platform';
import { requestNotificationPermission } from '../platform/notifications';
import {
  activePushOrigins,
  disableAllPush,
  disablePushFor,
  enablePushFor,
  isPushActiveFor,
  isWebPushSupported,
  storePushStrings,
} from '../platform/webPush';

/**
 * The words the push worker shows, in the selected language, with the
 * worker's own `{{name}}` placeholders left in (push-sw.js fills them).
 */
function pushStrings(): Record<string, string> {
  return {
    spaceMessageTitle: i18n.t('chat:notification.spaceMessageTitle', { author: '{{author}}', channel: '{{channel}}', space: '{{space}}' }),
    groupDmTitle: i18n.t('chat:notification.groupDmTitle', { author: '{{author}}', group: '{{group}}' }),
    attachmentOnly: i18n.t('chat:notification.attachmentOnly'),
    sticker: i18n.t('chat:stickers.sticker'),
    incomingCallTitle: i18n.t('voice:incomingCall.notificationTitle'),
    incomingCallBody: i18n.t('voice:incomingCall.notificationBody', { name: '{{name}}' }),
    friendRequestTitle: i18n.t('social:notifications.friendRequestTitle'),
    friendRequestBody: i18n.t('social:notifications.friendRequestBody', { name: '{{name}}' }),
  };
}

/**
 * Headless: asks for the notification permission when it is undecided, and
 * keeps this browser subscribed to Web Push on the instance serving
 * the page and on every connected instance while OS notifications are on
 * (docs/systems/push.md, "Client"), and unsubscribes it from all of them when
 * they are turned off or the permission is withdrawn. Does nothing in the
 * desktop app, which has no push service.
 */
export function PushController() {
  const { i18n: i18nInstance } = useTranslation();
  const enabled = useDesktopNotificationStore((s) => s.enabled);
  const permission = useDesktopNotificationStore((s) => s.permission);
  const refreshPermission = useDesktopNotificationStore((s) => s.refreshPermission);
  const userId = useAuthStore((s) => s.user?.id ?? null);
  const instances = useInstanceStore((s) => s.instances);
  const supported = isWebPushSupported();
  const signedIn = userId !== null;
  const wanted = enabled && permission === 'granted';
  const connectedKey = instances
    .filter((instance) => instance.status === 'connected')
    .map((instance) => instance.origin)
    .sort()
    .join('|');

  // The permission can change in the browser's site settings at any time.
  useEffect(() => {
    const refresh = () => refreshPermission();
    window.addEventListener('focus', refresh);
    document.addEventListener('visibilitychange', refresh);
    return () => {
      window.removeEventListener('focus', refresh);
      document.removeEventListener('visibilitychange', refresh);
    };
  }, [refreshPermission]);

  // Notifications are on by default, but a browser only shows its permission
  // prompt in answer to a user action: ask on the first click or key press
  // while the permission is undecided.
  useEffect(() => {
    if (isElectron() || !signedIn || !enabled || permission !== 'default') return;
    const ask = () => {
      remove();
      void requestNotificationPermission().finally(refreshPermission);
    };
    const remove = () => {
      window.removeEventListener('click', ask, true);
      window.removeEventListener('keydown', ask, true);
    };
    window.addEventListener('click', ask, true);
    window.addEventListener('keydown', ask, true);
    return remove;
  }, [signedIn, enabled, permission, refreshPermission]);

  useEffect(() => {
    if (!supported) return;
    void storePushStrings(pushStrings());
  }, [supported, i18nInstance.language]);

  useEffect(() => {
    // While the session loads there is nothing to decide: leaving the
    // subscriptions alone keeps their endpoints across reloads. Signing out
    // removes them (`revokePushOnSignOut`).
    if (!supported || !signedIn) return;
    if (!wanted) {
      void disableAllPush();
      return;
    }
    if (!isPushActiveFor('')) void enablePushFor('', api);
    for (const instance of useInstanceStore.getState().instances) {
      if (instance.status !== 'connected') continue;
      if (!isPushActiveFor(instance.origin)) void enablePushFor(instance.origin, instance.api);
    }
    // An instance the user removed stops pushing here. One that only lost its
    // connection is kept: it is still the user's and will reconnect.
    const known = new Set(useInstanceStore.getState().instances.map((instance) => instance.origin));
    for (const origin of activePushOrigins()) {
      if (origin !== '' && !known.has(origin)) void disablePushFor(origin);
    }
  }, [supported, signedIn, wanted, connectedKey]);

  return null;
}
