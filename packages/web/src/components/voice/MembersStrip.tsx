import React from 'react';
import { useTranslation } from 'react-i18next';
import type { GridTile } from '../../hooks/useLiveKit';
import type { TileDrag } from '../../hooks/useTileDrag';
import { VOICE_CHROME_ATTR } from '../../hooks/usePointerReveal';

/** Fades fullscreen chrome with the pointer, keeping it for keyboard focus and touch. */
export function fullscreenChromeFadeClass(revealed: boolean): string {
  return revealed
    ? 'opacity-100'
    : 'opacity-0 pointer-events-none focus-within:opacity-100 focus-within:pointer-events-auto [@media(hover:none)]:opacity-100 [@media(hover:none)]:pointer-events-auto [@media(any-pointer:coarse)]:opacity-100 [@media(any-pointer:coarse)]:pointer-events-auto';
}

interface MembersStripProps {
  tiles: GridTile[];
  /** `side` runs down the right edge and expects a row container; `bottom` expects a column. */
  side?: boolean;
  hidden: boolean;
  onHiddenChange: (hidden: boolean) => void;
  fullscreen: boolean;
  chromeRevealed: boolean;
  drag: TileDrag;
  /** Whether a tile can be dropped on the strip itself: only the stage moves tiles in and out of it. */
  isDropZone: boolean;
  /** Renders one thumbnail inside a wrapper of the given size classes. */
  renderThumbnail: (tile: GridTile, sizeClassName: string) => React.ReactNode;
}

/** The thumbnails beside a large view, with the button that shows and hides them. */
export function MembersStrip({
  tiles,
  side = false,
  hidden,
  onHiddenChange,
  fullscreen,
  chromeRevealed,
  drag,
  isDropZone,
  renderThumbnail,
}: MembersStripProps) {
  const { t } = useTranslation('voice');
  const floating = fullscreen && hidden;
  const label = hidden ? t('grid.showMembers') : t('grid.hideMembers');
  const chevron = side
    ? (hidden ? 'M14 7l-5 5 5 5z' : 'M10 7l5 5-5 5z')
    : (hidden ? 'M7 14l5-5 5 5z' : 'M7 10l5 5 5-5z');

  const toggleClassName = floating
    ? `absolute z-20 transition-opacity duration-300 ease-out ${
        side ? 'right-3 top-1/2 -translate-y-1/2' : 'bottom-24 left-1/2 -translate-x-1/2'
      } ${fullscreenChromeFadeClass(chromeRevealed)}`
    : `flex justify-center flex-shrink-0 ${side ? 'items-center px-1' : 'py-1'} ${fullscreen ? 'bg-black' : ''}`;

  // In fullscreen the strip keeps clear of what floats over the call: below it
  // the h-24 band of VoiceControlBar, and for a side strip the h-12 header.
  const stripClassName = side
    ? `w-[200px] max-w-[25%] min-w-[120px] flex-shrink-0 flex flex-col gap-2 p-2 overflow-y-auto no-scrollbar ${
        fullscreen ? 'bg-surface-base/90 pt-14 pb-24' : 'bg-surface-base/50'
      }`
    : `h-[120px] max-h-[calc(20*var(--app-vh))] min-h-[80px] flex-shrink-0 flex items-center gap-2 p-2 overflow-x-auto no-scrollbar ${
        fullscreen ? 'bg-surface-base/90 mb-24' : 'bg-surface-base/50'
      }`;

  // Auto margins centre the thumbnails without cutting the first ones off once
  // they overflow, which `justify-center` does.
  const sizeClassName = side
    ? 'w-full aspect-video flex-shrink-0 first:mt-auto last:mb-auto'
    : 'h-full aspect-video flex-shrink-0 first:ml-auto last:mr-auto';

  return (
    <>
      {/* Single toggle wrapper so the button stays mounted (preserving focus)
          across fullscreen expand/collapse transitions. When collapsed in
          fullscreen it floats and auto-hides with chromeRevealed; when
          expanded (or docked) it sits in normal flex flow so the large view
          shrinks cleanly beside the strip. */}
      <div
        data-testid={floating ? 'fullscreen-members-overlay' : 'members-toggle-bar'}
        {...(floating ? { [VOICE_CHROME_ATTR]: '' } : {})}
        className={toggleClassName}
      >
        <button
          onClick={(e) => {
            e.stopPropagation();
            onHiddenChange(!hidden);
          }}
          className={`${side ? 'px-1 py-3 flex-col' : 'px-4 py-1'} bg-black/60 hover:bg-black/80 rounded-full flex items-center gap-2 text-white/75 hover:text-white transition-colors text-xs backdrop-blur-sm`}
          title={label}
          aria-label={label}
        >
          <svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor">
            <path d={chevron} />
          </svg>
          <svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor">
            <path d="M14 8.00598C14 10.211 12.206 12.006 10 12.006C7.795 12.006 6 10.211 6 8.00598C6 5.80098 7.794 4.00598 10 4.00598C12.206 4.00598 14 5.80098 14 8.00598ZM2 19.006C2 15.473 5.29 13.006 10 13.006C14.711 13.006 18 15.473 18 19.006V20.006H2V19.006ZM20 20.006H22V19.006C22 16.451 20.178 14.471 17.532 13.471C19.461 14.601 20 16.561 20 19.006V20.006Z" />
          </svg>
          {!side && <span>{label}</span>}
        </button>
      </div>

      {!hidden && (
        <div
          data-testid="members-strip"
          {...(isDropZone ? drag.zoneProps('strip') : {})}
          className={`${stripClassName} ${drag.isOverZone('strip') ? 'ring-2 ring-inset ring-accent-primary' : ''}`}
        >
          {tiles.map((tile) => renderThumbnail(tile, sizeClassName))}
        </div>
      )}
    </>
  );
}
