import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useTranslation } from 'react-i18next';
import { useVoiceStore } from '../../stores/voiceStore';
import { useFloatingPosition } from '../../hooks/useFloatingPosition';
import { usePortalContainer } from '../../hooks/usePortalContainer';
import { VOICE_CHROME_ATTR } from '../../hooks/usePointerReveal';
import { VOICE_LAYOUTS, type VoiceLayout } from '../../utils/tileArrangement';

const LAYOUT_LABELS = {
  grid: 'layout.grid',
  stage: 'layout.stage',
  'stage-side': 'layout.stageSide',
} as const satisfies Record<VoiceLayout, string>;

const LAYOUT_ICONS: Record<VoiceLayout, string> = {
  grid: 'M3 4h8v7H3V4zm10 0h8v7h-8V4zM3 13h8v7H3v-7zm10 0h8v7h-8v-7z',
  stage: 'M3 4h18v10H3V4zm0 12h5v4H3v-4zm6.5 0h5v4h-5v-4zm6.5 0h5v4h-5v-4z',
  'stage-side': 'M3 4h12v16H3V4zm14 0h4v4.5h-4V4zm0 5.75h4v4.5h-4v-4.5zm0 5.75h4V20h-4v-4.5z',
};

function LayoutIcon({ layout, size }: { layout: VoiceLayout; size: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="currentColor" className="flex-shrink-0" aria-hidden="true">
      <path d={LAYOUT_ICONS[layout]} />
    </svg>
  );
}

/** Picks how the call's tiles are laid out. Sits in the desktop voice header. */
export function VoiceLayoutButton() {
  const { t } = useTranslation('voice');
  const layout = useVoiceStore((s) => s.voiceLayout);
  const setVoiceLayout = useVoiceStore((s) => s.setVoiceLayout);
  const setFocusedParticipant = useVoiceStore((s) => s.setFocusedParticipant);
  const [open, setOpen] = useState(false);
  const anchorRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const portalContainer = usePortalContainer();
  const { style } = useFloatingPosition(anchorRef, menuRef, { placement: 'bottom', offset: 8, enabled: open });

  useEffect(() => {
    if (!open) return;
    menuRef.current?.querySelector<HTMLButtonElement>('[aria-checked="true"]')?.focus();
    const closeOutside = (event: MouseEvent) => {
      const target = event.target as Node;
      // The anchor's own click toggles the menu; closing here first would make
      // that click open it again.
      if (anchorRef.current?.contains(target) || menuRef.current?.contains(target)) return;
      setOpen(false);
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        // Stops before the control bar's window listener, which leaves fullscreen.
        event.preventDefault();
        event.stopPropagation();
        setOpen(false);
        anchorRef.current?.focus();
        return;
      }
      if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp') return;
      const items = Array.from(menuRef.current?.querySelectorAll<HTMLButtonElement>('button') ?? []);
      const index = items.indexOf(document.activeElement as HTMLButtonElement);
      if (index < 0) return;
      event.preventDefault();
      items[(index + (event.key === 'ArrowDown' ? 1 : -1) + items.length) % items.length]?.focus();
    };
    document.addEventListener('mousedown', closeOutside);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', closeOutside);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [open]);

  const select = (event: React.MouseEvent, next: VoiceLayout) => {
    setVoiceLayout(next);
    // A focused tile covers every layout, so the choice would show nothing.
    setFocusedParticipant(null);
    setOpen(false);
    // Keyboard activation only (detail 0): after a mouse press, focus left in
    // the header would hold the fullscreen chrome open through `focus-within`.
    if (event.detail === 0) anchorRef.current?.focus();
  };

  return (
    <>
      <button
        ref={anchorRef}
        type="button"
        onClick={() => setOpen((value) => !value)}
        className={`w-8 h-8 flex items-center justify-center transition-colors rounded-[4px] hover:bg-interactive-hover ${
          open ? 'text-txt-primary' : 'text-txt-tertiary hover:text-txt-secondary'
        }`}
        title={t('layout.title')}
        aria-label={t('layout.title')}
        aria-haspopup="menu"
        aria-expanded={open}
      >
        <LayoutIcon layout={layout} size={20} />
      </button>
      {open && createPortal(
        <div
          ref={menuRef}
          style={style}
          role="menu"
          aria-label={t('layout.title')}
          {...{ [VOICE_CHROME_ATTR]: '' }}
          className="glass rounded-md p-1.5 min-w-[200px]"
        >
          {VOICE_LAYOUTS.map((option) => (
            <button
              key={option}
              type="button"
              role="menuitemradio"
              aria-checked={option === layout}
              onClick={(event) => select(event, option)}
              className={`w-full text-left px-2 py-1.5 text-sm rounded-sm flex items-center gap-2 outline-none hover:bg-accent-primary hover:text-white focus-visible:bg-accent-primary focus-visible:text-white ${
                option === layout ? 'text-txt-primary font-semibold' : 'text-txt-secondary'
              }`}
            >
              <LayoutIcon layout={option} size={16} />
              <span className="flex-1">{t(LAYOUT_LABELS[option])}</span>
              {option === layout && (
                <svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor" className="flex-shrink-0" aria-hidden="true">
                  <path d="M9 16.17L4.83 12l-1.42 1.41L9 19 21 7l-1.41-1.41z" />
                </svg>
              )}
            </button>
          ))}
        </div>,
        portalContainer,
      )}
    </>
  );
}
