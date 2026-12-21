import React, { useState } from 'react';
import { Trans, useTranslation } from 'react-i18next';
import { ConfirmDialog } from './ConfirmDialog';
import { Tooltip } from './Tooltip';

const SYNC_ICON = 'M12 4V1L8 5l4 4V6c3.31 0 6 2.69 6 6 0 1.01-.25 1.97-.7 2.8l1.46 1.46C19.54 15.03 20 13.57 20 12c0-4.42-3.58-8-8-8zm0 14c-3.31 0-6-2.69-6-6 0-1.01.25-1.97.7-2.8L5.24 7.74C4.46 8.97 4 10.43 4 12c0 4.42 3.58 8 8 8v3l4-4-4-4v3z';

/**
 * A channel's link to its category (permissions.md, "Channels synced with
 * their category"), shown above the channel's overrides.
 */
export interface CategorySync {
  /** The category's name, as the sidebar shows it. */
  categoryName: string;
  /** Whether the channel's saved overrides say exactly what the category's say. */
  synced: boolean;
  /** Make the channel's overrides a copy of the category's; rejects with the server's refusal. */
  sync: () => Promise<unknown>;
}

/**
 * Whether a channel's overrides match its category's, and, when they do not,
 * a button that copies the category's onto the channel after a confirmation.
 * `blocked` is set while the editor holds unsaved changes, which a sync would
 * throw away.
 */
export function CategorySyncNote({
  categoryName,
  synced,
  blocked,
  onSync,
}: {
  categoryName: string;
  synced: boolean;
  blocked: boolean;
  /** Runs the sync; resolves once it has landed or failed (the editor shows the failure). */
  onSync: () => Promise<void>;
}) {
  const { t } = useTranslation(['spaces', 'common']);
  const [confirming, setConfirming] = useState(false);
  const [syncing, setSyncing] = useState(false);

  const handleConfirm = async () => {
    setSyncing(true);
    try {
      await onSync();
    } finally {
      setSyncing(false);
      setConfirming(false);
    }
  };

  const button = (
    <button
      type="button"
      onClick={() => setConfirming(true)}
      disabled={blocked || syncing}
      className="flex-shrink-0 px-2.5 py-1 rounded-full text-xs font-medium text-txt-primary bg-white/[0.06] hover:bg-white/[0.1] transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
    >
      {syncing ? t('spaces:permissions.categorySync.syncing') : t('spaces:permissions.categorySync.syncNow')}
    </button>
  );

  return (
    <>
      <div className="flex items-center gap-2 px-3 py-2 rounded-lg bg-white/[0.03] text-[13px] text-txt-secondary">
        <svg
          width="14"
          height="14"
          viewBox="0 0 24 24"
          fill="currentColor"
          aria-hidden="true"
          className={`flex-shrink-0 ${synced ? 'text-accent-mint' : 'text-accent-amber'}`}
        >
          <path d={SYNC_ICON} />
        </svg>
        <div className="flex-1 min-w-0">
          <Trans
            t={t}
            i18nKey={synced ? 'spaces:permissions.categorySync.synced' : 'spaces:permissions.categorySync.notSynced'}
            values={{ name: categoryName }}
            components={{ strong: <strong className="font-semibold text-txt-primary" /> }}
          />
        </div>
        {!synced && (blocked ? (
          <Tooltip content={t('spaces:permissions.categorySync.saveFirst')}>
            <span>{button}</span>
          </Tooltip>
        ) : button)}
      </div>

      <ConfirmDialog
        isOpen={confirming}
        onClose={() => setConfirming(false)}
        onConfirm={handleConfirm}
        title={t('spaces:permissions.categorySync.confirmTitle', { name: categoryName })}
        description={
          <Trans
            t={t}
            i18nKey="spaces:permissions.categorySync.confirmDescription"
            values={{ name: categoryName }}
            components={{ strong: <strong /> }}
          />
        }
        confirmLabel={t('spaces:permissions.categorySync.confirm')}
        variant="warning"
        loading={syncing}
      />
    </>
  );
}
