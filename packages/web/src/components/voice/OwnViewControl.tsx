import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useTranslation } from 'react-i18next';
import { useFloatingPosition } from '../../hooks/useFloatingPosition';
import { usePortalContainer } from '../../hooks/usePortalContainer';
import { useVoiceStore } from '../../stores/voiceStore';

interface OwnViewControlProps {
  className: string;
  /** Applied instead of `className` while something of the user is hidden. */
  activeClassName: string;
  onMenuOpenChange?: (open: boolean) => void;
}

interface OwnViewOptionProps {
  label: string;
  checked: boolean;
  disabled?: boolean;
  /** Why the option is greyed out. */
  disabledReason?: string;
  onChange: (checked: boolean) => void;
}

function OwnViewOption({ label, checked, disabled = false, disabledReason, onChange }: OwnViewOptionProps) {
  return (
    <button
      type="button"
      role="checkbox"
      aria-checked={checked}
      disabled={disabled}
      title={disabled ? disabledReason : undefined}
      onClick={() => onChange(!checked)}
      className="w-full flex items-center gap-3 px-2 py-2 rounded text-left text-sm text-txt-primary transition-colors enabled:hover:bg-interactive-hover disabled:opacity-40 disabled:cursor-not-allowed"
    >
      <span className="flex-1 min-w-0">{label}</span>
      <span
        aria-hidden="true"
        className={`w-4 h-4 flex-shrink-0 rounded border flex items-center justify-center transition-colors ${
          checked ? 'bg-accent-primary border-accent-primary' : 'border-txt-tertiary'
        }`}
      >
        {checked && (
          <svg width="10" height="10" viewBox="0 0 24 24" fill="white">
            <path d="M9 16.17L4.83 12l-1.42 1.41L9 19 21 7l-1.41-1.41z" />
          </svg>
        )}
      </span>
    </button>
  );
}

/**
 * Control-bar button and menu to hide the user's own tiles: the one with their
 * avatar or camera, and the one of their screen share. It changes this client's
 * view only; nothing is unpublished and nobody else is told.
 */
export function OwnViewControl({ className, activeClassName, onMenuOpenChange }: OwnViewControlProps) {
  const { t } = useTranslation('voice');
  const hidden = useVoiceStore((s) => s.ownViewHidden);
  const setHidden = useVoiceStore((s) => s.setOwnViewHidden);
  const remembered = useVoiceStore((s) => s.ownViewRemembered);
  const setRemembered = useVoiceStore((s) => s.setOwnViewRemembered);
  const isScreenSharing = useVoiceStore((s) => s.isScreenSharing);
  const [open, setOpen] = useState(false);
  const anchorRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const portalContainer = usePortalContainer();
  const { style } = useFloatingPosition(anchorRef, menuRef, { placement: 'top', offset: 12, enabled: open });

  // A remembered choice about a share that is not running hides nothing right now.
  const hidesSomething = hidden.tile || (hidden.screen && isScreenSharing);

  useEffect(() => {
    onMenuOpenChange?.(open);
  }, [open, onMenuOpenChange]);

  useEffect(() => {
    if (!open) return;
    menuRef.current?.querySelector<HTMLButtonElement>('button:not(:disabled)')?.focus();
    const closeOutside = (event: MouseEvent) => {
      const target = event.target as Node;
      // The anchor's own click toggles the menu; closing here first would make
      // that click open it again.
      if (anchorRef.current?.contains(target) || menuRef.current?.contains(target)) return;
      setOpen(false);
    };
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      // Stops before the control bar's window listener, which leaves fullscreen.
      event.preventDefault();
      event.stopPropagation();
      setOpen(false);
      anchorRef.current?.focus();
    };
    document.addEventListener('mousedown', closeOutside);
    document.addEventListener('keydown', closeOnEscape);
    return () => {
      document.removeEventListener('mousedown', closeOutside);
      document.removeEventListener('keydown', closeOnEscape);
    };
  }, [open]);

  return (
    <>
      <button
        ref={anchorRef}
        type="button"
        onClick={() => setOpen((value) => !value)}
        className={hidesSomething ? activeClassName : className}
        title={t('ownView.title')}
        aria-label={t('ownView.title')}
        aria-haspopup="dialog"
        aria-expanded={open}
      >
        <svg width="20" height="20" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
          <path d="M12 4.5C7 4.5 2.73 7.61 1 12c1.73 4.39 6 7.5 11 7.5s9.27-3.11 11-7.5c-1.73-4.39-6-7.5-11-7.5zM12 17c-2.76 0-5-2.24-5-5s2.24-5 5-5 5 2.24 5 5-2.24 5-5 5zm0-8c-1.66 0-3 1.34-3 3s1.34 3 3 3 3-1.34 3-3-1.34-3-3-3z" />
          {hidesSomething && (
            <line x1="3" y1="3" x2="21" y2="21" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" />
          )}
        </svg>
      </button>
      {open && createPortal(
        <div
          ref={menuRef}
          style={style}
          role="dialog"
          aria-label={t('ownView.title')}
          className="w-[270px] glass rounded-lg overflow-hidden"
        >
          <div className="px-3 py-2 border-b border-border-hard">
            <div className="text-[14px] font-bold text-txt-primary">{t('ownView.title')}</div>
            <div className="mt-0.5 text-xs text-txt-secondary">{t('ownView.localOnly')}</div>
          </div>
          <div className="p-1.5">
            <OwnViewOption
              label={t('ownView.hideTile')}
              checked={hidden.tile}
              onChange={(tile) => setHidden({ tile })}
            />
            <OwnViewOption
              label={t('ownView.hideScreen')}
              checked={hidden.screen}
              disabled={!isScreenSharing}
              disabledReason={t('ownView.notSharing')}
              onChange={(screen) => setHidden({ screen })}
            />
          </div>
          <div className="p-1.5 border-t border-border-hard">
            <OwnViewOption
              label={t('ownView.remember')}
              checked={remembered}
              onChange={setRemembered}
            />
          </div>
        </div>,
        portalContainer,
      )}
    </>
  );
}
