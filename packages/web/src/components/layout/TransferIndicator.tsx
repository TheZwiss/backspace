import { useState, useRef, useEffect, useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { useTransferStore, type Transfer } from '../../stores/transferStore';
import { useComposerStore } from '../../stores/composerStore';
import { useFormatters } from '../../i18n/formatters';
import { transferProgress } from '../../utils/transferProgress';

export function TransferIndicator() {
  const { t } = useTranslation(['uploads', 'common']);
  // Subscribe to the Map directly. `listVisible()` returns a fresh array each call,
  // which would force a re-render on every store mutation. The Map reference only
  // changes when transfers are added/removed/updated, so useMemo recomputes only
  // when needed.
  const transfersMap = useTransferStore((s) => s.transfers);
  const visible = useMemo(
    () => Array.from(transfersMap.values()).filter((t) => t.tray),
    [transfersMap],
  );

  const pause = useTransferStore((s) => s.pauseUpload);
  const resume = useTransferStore((s) => s.resumeUpload);
  const abort = useTransferStore((s) => s.abortUpload);
  const pauseDl = useTransferStore((s) => s.pauseDownload);
  const resumeDl = useTransferStore((s) => s.resumeDownload);
  const abortDl = useTransferStore((s) => s.abortDownload);
  const dismiss = (transfer: Transfer) => {
    // Clearing the tray must not remove a staged attachment from its draft.
    if (transfer.channelId && useComposerStore.getState().get(transfer.channelId).stagedTransferIds.includes(transfer.id)) {
      useTransferStore.setState(s => {
        const transfers = new Map(s.transfers);
        transfers.set(transfer.id, { ...transfer, tray: false });
        return { transfers };
      });
    } else {
      useTransferStore.getState().remove(transfer.id);
    }
  };

  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  // Click-outside-to-close. iOS Safari does not synthesize `mousedown` from
  // touch reliably, so we listen for `touchstart` alongside `mousedown` so the
  // panel dismisses on the first tap on touch devices. Mirrors the pattern
  // used in AudioInputSection.tsx.
  useEffect(() => {
    if (!open) return;
    const onPointerDown = (e: MouseEvent | TouchEvent) => {
      if (!ref.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener('mousedown', onPointerDown);
    document.addEventListener('touchstart', onPointerDown, { passive: true });
    return () => {
      document.removeEventListener('mousedown', onPointerDown);
      document.removeEventListener('touchstart', onPointerDown);
    };
  }, [open]);

  const active = visible.filter(
    (t) => t.state === 'active' || t.state === 'processing' || t.state === 'paused' || t.state === 'queued',
  );
  const failed = visible.some((t) => t.state === 'failed');
  const idle = visible.length === 0;

  const badgeColor = failed ? 'bg-accent-rose' : 'bg-accent-amber';

  return (
    <div className="relative" ref={ref}>
      <button
        onClick={() => setOpen((v) => !v)}
        className={`relative w-8 h-8 flex items-center justify-center rounded-[6px] transition-colors ${
          idle
            ? 'text-txt-tertiary/60 hover:text-txt-tertiary hover:bg-interactive-hover'
            : 'text-txt-tertiary hover:text-txt-primary hover:bg-interactive-hover'
        }`}
        title={t('uploads:transfers.title')}
        aria-label={t('uploads:transfers.title')}
      >
        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
          <path d="M12 4v12m0 0l-4-4m4 4l4-4M4 20h16" />
        </svg>
        {active.length > 0 && (
          <span className={`absolute -top-0.5 -right-0.5 ${badgeColor} text-black text-[10px] font-medium rounded-full px-1.5 leading-4 min-w-[16px] text-center`}>
            {active.length}
          </span>
        )}
      </button>
      {open && (
        // Desktop: anchor below the trigger via `absolute right-0 top-full`.
        // Mobile (<768px): switch to `fixed` so the panel pins to the viewport
        // right edge with an 8px margin instead of inheriting the trigger's
        // x-position. This prevents left-edge clipping on narrow viewports
        // (e.g. 320px) where the trigger sits well to the left of the
        // viewport's right edge — `right-0` would otherwise anchor the
        // panel to the trigger's right and let the 300px panel extend off
        // the left of the viewport.
        <div className="fixed right-2 top-14 desktop:absolute desktop:right-0 desktop:top-full desktop:mt-2 w-[min(300px,calc(calc(100*var(--app-vw))-16px))] glass z-50 rounded-lg overflow-hidden">
          <div className="px-3 py-2 border-b border-border-soft text-xs flex justify-between items-center">
            <span className="text-txt-secondary">
              {t('uploads:transfers.count', { count: visible.length })}
            </span>
            <button
              onClick={() =>
                visible
                  .filter((t) => t.state === 'completed' || t.state === 'aborted')
                  .forEach(dismiss)
              }
              className="text-txt-tertiary hover:text-txt-primary transition-colors"
            >
              {t('uploads:transfers.clearCompleted')}
            </button>
          </div>
          {visible.length === 0 && (
            <div className="px-3 py-6 text-center text-txt-tertiary text-xs">
              {t('uploads:transfers.empty')}
            </div>
          )}
          <div className="max-h-[400px] overflow-y-auto">
            {visible.map((t) => (
              <TransferRow
                key={t.id}
                transfer={t}
                onPause={() => (t.type === 'upload' ? pause(t.id) : pauseDl(t.id))}
                onResume={() => {
                  if (t.type === 'upload') void resume(t.id);
                  else void resumeDl(t.id);
                }}
                onAbort={() => (t.type === 'upload' ? abort(t.id) : abortDl(t.id))}
                onDismiss={() => dismiss(t)}
              />
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

interface TransferRowProps {
  transfer: Transfer;
  onPause: () => void;
  onResume: () => void;
  onAbort: () => void;
  onDismiss: () => void;
}

function TransferRow({ transfer, onPause, onResume, onAbort, onDismiss }: TransferRowProps) {
  const { t } = useTranslation(['uploads', 'common']);
  const { formatBytes, formatPercent } = useFormatters();
  const { percent: pct, finalizing } = transferProgress(
    transfer.type, transfer.state, transfer.progress.loaded, transfer.progress.total,
  );
  const storagePct = transfer.state === 'active' && transfer.storageLoaded !== undefined
    ? transferProgress('upload', 'processing', transfer.storageLoaded, transfer.progress.total).percent
    : undefined;
  const barColor =
    transfer.state === 'failed'
      ? 'bg-accent-rose'
      : transfer.state === 'completed'
      ? 'bg-accent-mint'
      : 'bg-accent-mint/70';
  return (
    <div className="px-3 py-2 border-b border-border-soft last:border-none">
      <div className="flex items-center gap-2 text-[11px]">
        <span className="text-txt-tertiary text-[10px]">
          {transfer.type === 'upload' ? '↑' : '↓'}
        </span>
        <span className="text-txt-primary truncate flex-1">{transfer.file.name}</span>
      </div>
      <div className="mt-1 h-[3px] bg-surface-input rounded overflow-hidden">
        <div className={`h-full ${barColor} transition-[width] ${finalizing ? 'motion-safe:animate-pulse' : ''}`} style={{ width: `${pct}%` }} />
      </div>
      {storagePct !== undefined && (
        <div className="mt-1 text-[10px] text-txt-secondary tabular-nums">
          {t('uploads:transfers.status.processing', { percent: formatPercent(storagePct) })}
        </div>
      )}
      <div className="mt-1 flex justify-between items-center text-[10px] text-txt-tertiary gap-2">
        <span className="truncate">
          {transfer.state === 'completed'
            ? t('uploads:transfers.status.done')
            : transfer.state === 'failed'
            ? t('uploads:transfers.status.failed', { reason: transfer.error?.message ?? t('common:states.unknown') })
            : transfer.state === 'aborted'
            ? t('uploads:transfers.status.aborted')
            : transfer.state === 'processing'
            ? transfer.processingRetrying
              ? t('uploads:transfers.status.retrying')
              : t('uploads:transfers.status.processing', { percent: formatPercent(pct) })
            : finalizing
            ? t('uploads:transfers.status.finalizing')
            : t('uploads:transfers.status.progress', {
                loaded: formatBytes(transfer.progress.loaded),
                total: formatBytes(transfer.progress.total),
              })}
        </span>
        <span className="flex gap-2 flex-shrink-0">
          {transfer.state === 'active' && !finalizing && (
            <button onClick={onPause} className="hover:text-txt-primary transition-colors">
              {t('common:actions.pause')}
            </button>
          )}
          {transfer.state === 'paused' && (
            <button onClick={onResume} className="hover:text-txt-primary transition-colors">
              {t('common:actions.resume')}
            </button>
          )}
          {(transfer.state === 'active' ||
            transfer.state === 'paused' ||
            transfer.state === 'queued') && (
            <button onClick={onAbort} className="hover:text-accent-rose transition-colors">
              {t('common:actions.abort')}
            </button>
          )}
          {(transfer.state === 'completed' ||
            transfer.state === 'failed' ||
            transfer.state === 'aborted') && (
            <button onClick={onDismiss} className="hover:text-txt-primary transition-colors">
              {t('common:actions.dismiss')}
            </button>
          )}
        </span>
      </div>
    </div>
  );
}
