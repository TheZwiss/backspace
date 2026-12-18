import { useState, useSyncExternalStore } from 'react';
import { useTranslation } from 'react-i18next';
import { Toggle } from '../../ui/Toggle';
import { isElectron } from '../../../platform/platform';
import { showTestNotification } from '../../../platform/notifications';
import { useUIStore } from '../../../stores/uiStore';
import { activePushOrigins, isWebPushSupported, onPushStateChange } from '../../../platform/webPush';
import { useDesktopNotificationStore } from '../../../stores/desktopNotificationStore';

/** Apple devices only offer Web Push to a web app added to the Home Screen. */
function isAppleMobileBrowser(): boolean {
  const ua = navigator.userAgent;
  const iPadAsMac = navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1;
  const standalone = window.matchMedia?.('(display-mode: standalone)').matches === true;
  return (/iPhone|iPad|iPod/.test(ua) || iPadAsMac) && !standalone;
}

/**
 * Notifications on this device (docs/systems/sounds.md, "OS notifications";
 * docs/systems/push.md). Which messages alert is set per space and channel;
 * this panel only decides whether this device shows them.
 */
export function NotificationsPanel() {
  const { t } = useTranslation(['settings']);
  const enabled = useDesktopNotificationStore((s) => s.enabled);
  const permission = useDesktopNotificationStore((s) => s.permission);
  const setEnabled = useDesktopNotificationStore((s) => s.setEnabled);
  const pushCount = useSyncExternalStore(onPushStateChange, () => activePushOrigins().length);
  const [busy, setBusy] = useState(false);
  const desktop = isElectron();
  const on = enabled && permission === 'granted';

  const handleToggle = async (next: boolean) => {
    setBusy(true);
    try {
      await setEnabled(next);
    } finally {
      setBusy(false);
    }
  };

  const handleTest = async () => {
    const result = await showTestNotification(t('settings:notifications.test.title'), t('settings:notifications.test.body'));
    const addToast = useUIStore.getState().addToast;
    if (result === 'shown') addToast(t('settings:notifications.test.sent'), 'info', 6000);
    else addToast(t('settings:notifications.test.failed'), 'warning', 6000);
  };

  let status: { text: string; tone: 'muted' | 'warning' } | null = null;
  if (!desktop) {
    if (permission === 'unsupported') {
      status = { text: t('settings:notifications.status.unsupported'), tone: 'warning' };
    } else if (permission === 'denied') {
      status = { text: t('settings:notifications.status.blocked'), tone: 'warning' };
    } else if (on && isWebPushSupported()) {
      status = { text: pushCount > 0 ? t('settings:notifications.status.pushActive') : t('settings:notifications.status.pushStarting'), tone: 'muted' };
    } else if (on) {
      status = { text: t('settings:notifications.status.pushUnavailable'), tone: 'muted' };
    } else if (isAppleMobileBrowser()) {
      status = { text: t('settings:notifications.status.appleHomeScreen'), tone: 'muted' };
    }
  }

  return (
    <div className="space-y-5">
      <h2 className="text-lg font-semibold text-txt-primary mb-6">{t('settings:notifications.title')}</h2>
      <div>
        <div className="text-[11px] font-semibold text-txt-tertiary uppercase tracking-wider mb-1.5">
          {t('settings:notifications.device.sectionTitle')}
        </div>
        <div className="rounded-lg bg-white/[0.03] border border-white/[0.04] p-3.5">
          <div className="flex items-center justify-between py-1">
            <div className="flex-1 mr-4">
              <div className="text-sm text-txt-primary">{t('settings:notifications.device.label')}</div>
              <div className="text-xs text-txt-tertiary mt-0.5">
                {desktop ? t('settings:notifications.device.descriptionDesktop') : t('settings:notifications.device.descriptionBrowser')}
              </div>
            </div>
            <Toggle
              enabled={on}
              onChange={(next) => { void handleToggle(next); }}
              disabled={busy || permission === 'unsupported'}
              ariaLabel={t('settings:notifications.device.label')}
            />
          </div>
          {status && (
            <div className={`text-xs mt-2 ${status.tone === 'warning' ? 'text-accent-rose' : 'text-txt-tertiary'}`}>
              {status.text}
            </div>
          )}
          {on && (
            <div className="pt-3">
              <button
                type="button"
                onClick={() => { void handleTest(); }}
                className="px-3 py-1.5 text-sm text-txt-secondary hover:text-txt-primary bg-white/[0.04] hover:bg-white/[0.08] rounded-lg transition-colors"
              >
                {t('settings:notifications.test.button')}
              </button>
            </div>
          )}
        </div>
        <div className="text-xs text-txt-tertiary mt-2">{t('settings:notifications.whatAlerts')}</div>
      </div>
    </div>
  );
}
