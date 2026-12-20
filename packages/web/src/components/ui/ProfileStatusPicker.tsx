import { useId, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { CHOSEN_USER_STATUSES, type ChosenUserStatus } from '@backspace/shared';
import { useAuthStore, selectMyChosenStatus } from '../../stores/authStore';
import { useUIStore } from '../../stores/uiStore';
import { describeError } from '../../i18n/errors';

const STATUS_DOT: Record<ChosenUserStatus, string> = {
  online: 'bg-status-online',
  idle: 'bg-status-idle',
  dnd: 'bg-status-dnd',
};

const STATUS_LABEL_KEY = {
  online: 'common:states.online',
  idle: 'common:states.idle',
  dnd: 'common:states.doNotDisturb',
} as const satisfies Record<ChosenUserStatus, string>;

/**
 * The signed-in user's status on their own profile card: a row naming the
 * current status that unfolds the three choices. A choice goes through
 * `authStore.updateProfile`, which sends it to the account that owns it (the
 * page's instance, or the true home of a replicated session), the same path
 * as the settings panel (activity-presence.md, "Where a change goes").
 */
export function ProfileStatusPicker() {
  const { t } = useTranslation(['social', 'common']);
  // Unknown until the true home reports, for a replicated session: shown as
  // online, as the settings panel does.
  const current: ChosenUserStatus = useAuthStore(selectMyChosenStatus) ?? 'online';
  const updateProfile = useAuthStore((s) => s.updateProfile);
  const addToast = useUIStore((s) => s.addToast);
  const [open, setOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const menuId = useId();

  const choose = async (status: ChosenUserStatus) => {
    if (saving) return;
    if (status === current) {
      setOpen(false);
      return;
    }
    setSaving(true);
    try {
      await updateProfile({ status });
      setOpen(false);
    } catch (err) {
      addToast(t('social:profile.status.changeFailed', { reason: describeError(err) }), 'warning');
    } finally {
      setSaving(false);
    }
  };

  // Pulled out by the rows' own padding so the dots line up with the text
  // above while the hover highlight still has room around them.
  return (
    <div className="-mx-2">
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-expanded={open}
        aria-controls={open ? menuId : undefined}
        title={t('social:profile.status.change')}
        className="w-full flex items-center gap-2.5 px-2 py-1.5 rounded-md text-left hover:bg-white/[0.05] transition-colors"
      >
        <span className={`w-2.5 h-2.5 rounded-full flex-shrink-0 ${STATUS_DOT[current]}`} aria-hidden="true" />
        <span className="flex-1 min-w-0 text-[13px] text-txt-primary truncate">{t(STATUS_LABEL_KEY[current])}</span>
        <svg
          width="16"
          height="16"
          viewBox="0 0 24 24"
          fill="currentColor"
          aria-hidden="true"
          className={`text-txt-tertiary flex-shrink-0 transition-transform ${open ? 'rotate-90' : ''}`}
        >
          <path d="M10 6L8.59 7.41 13.17 12l-4.58 4.59L10 18l6-6z" />
        </svg>
      </button>

      {open && (
        <div
          id={menuId}
          role="menu"
          aria-label={t('social:profile.status.change')}
          className="mt-1 space-y-0.5"
        >
          {CHOSEN_USER_STATUSES.map((status) => {
            const active = status === current;
            return (
              <button
                key={status}
                type="button"
                role="menuitemradio"
                aria-checked={active}
                disabled={saving}
                onClick={() => { void choose(status); }}
                className={`w-full flex items-center gap-2.5 pl-6 pr-2 py-1.5 rounded-md text-left transition-colors disabled:opacity-60 disabled:cursor-wait ${
                  active ? 'bg-white/[0.06]' : 'hover:bg-white/[0.05]'
                }`}
              >
                <span className={`w-2.5 h-2.5 rounded-full flex-shrink-0 ${STATUS_DOT[status]}`} aria-hidden="true" />
                <span className={`flex-1 min-w-0 text-[13px] truncate ${active ? 'text-txt-primary' : 'text-txt-secondary'}`}>
                  {t(STATUS_LABEL_KEY[status])}
                </span>
                {active && (
                  <svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true" className="text-accent-primary flex-shrink-0">
                    <path d="M9 16.17L4.83 12l-1.42 1.41L9 19 21 7l-1.41-1.41z" />
                  </svg>
                )}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
