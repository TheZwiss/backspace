import React, { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useTranslation } from 'react-i18next';
import { Avatar } from '../ui/Avatar';
import { Tooltip } from '../ui/Tooltip';
import { useVoiceStore } from '../../stores/voiceStore';
import { useUIStore } from '../../stores/uiStore';
import { useFloatingPosition } from '../../hooks/useFloatingPosition';
import { usePortalContainer } from '../../hooks/usePortalContainer';
import { useVoiceParticipantMeta } from '../../hooks/useVoiceParticipantMeta';
import { streamWatchersOf } from '../../utils/streamWatchers';
import type { ParticipantInfo } from '../../hooks/useLiveKit';

interface StreamWatchersBadgeProps {
  /** The local participant's LiveKit identity: the sharer whose viewers are listed. */
  sharerIdentity: string;
  /**
   * False while the tile's chrome is faded out: the badge must not stay
   * clickable while invisible (its own pointer-events would override the
   * faded parent's).
   */
  interactive: boolean;
}

/** Avatar edge in px; must match the grid column width (`32px`) in the list below. */
const WATCHER_AVATAR_PX = 32;

function EyeIcon({ size }: { size: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="currentColor" aria-hidden="true" className="flex-shrink-0">
      <path d="M12 4.5C7 4.5 2.73 7.61 1 12c1.73 4.39 6 7.5 11 7.5s9.27-3.11 11-7.5c-1.73-4.39-6-7.5-11-7.5zM12 17c-2.76 0-5-2.24-5-5s2.24-5 5-5 5 2.24 5 5-2.24 5-5 5zm0-8c-1.66 0-3 1.34-3 3s1.34 3 3 3 3-1.34 3-3-1.34-3-3-3z" />
    </svg>
  );
}

interface WatcherAvatarProps {
  participant: ParticipantInfo;
  /** Touch layout: no hover, so a tap names the viewer under the grid instead of a tooltip. */
  touch: boolean;
  selected: boolean;
  onSelect: (identity: string) => void;
}

/**
 * One viewer: their avatar, named by a tooltip shown at once on hover, or on a
 * touch screen (where `Tooltip` renders nothing) by a tap that shows the name
 * under the grid. Its own component so the metadata hook runs once per viewer.
 */
function WatcherAvatar({ participant, touch, selected, onSelect }: WatcherAvatarProps) {
  const { displayName, avatar, user } = useVoiceParticipantMeta(participant);
  const face = (
    <Avatar
      src={avatar}
      name={displayName}
      size={WATCHER_AVATAR_PX}
      userId={participant.homeUserId ?? participant.userId}
      user={user ?? undefined}
    />
  );
  if (touch) {
    return (
      <li className="flex">
        <button
          type="button"
          onClick={() => onSelect(participant.identity)}
          aria-label={displayName}
          aria-pressed={selected}
          // Sized to the avatar and laid out as flex: as an inline box the
          // avatar sits on the text baseline, the button grows taller than
          // wide and its ring turns into an oval.
          className={`flex flex-shrink-0 w-8 h-8 p-0 rounded-full transition-shadow focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-primary ${
            selected ? 'ring-2 ring-accent-primary' : ''
          }`}
        >
          {face}
        </button>
      </li>
    );
  }
  return (
    <li className="flex">
      <Tooltip content={displayName} position="top" delay={0}>
        {face}
        {/* The tooltip shows on hover only; screen readers read this instead. */}
        <span className="sr-only">{displayName}</span>
      </Tooltip>
    </li>
  );
}

/** The tapped viewer's name, under the grid (touch layout). */
function SelectedWatcherName({ participant }: { participant: ParticipantInfo }) {
  const { displayName } = useVoiceParticipantMeta(participant);
  return (
    <p data-testid="stream-watcher-name" aria-live="polite" className="px-3 pb-2.5 -mt-1 text-[13px] font-medium text-txt-primary truncate max-w-[246px]">
      {displayName}
    </p>
  );
}

/**
 * The viewer count on the local user's own stream tile, and the list of who is
 * watching behind it. Only the sharer sees it: its client is the only one that
 * heard every `stream_watch` ping since the share started (see
 * `utils/streamWatchers.ts`).
 */
export function StreamWatchersBadge({ sharerIdentity, interactive }: StreamWatchersBadgeProps) {
  const { t } = useTranslation('voice');
  const streamWatchers = useVoiceStore((s) => s.streamWatchers);
  const participants = useVoiceStore((s) => s.participants);
  const watchers = useMemo(
    () => streamWatchersOf(sharerIdentity, streamWatchers, participants),
    [sharerIdentity, streamWatchers, participants],
  );
  const count = watchers.length;
  const touch = useUIStore((s) => s.isMobile);

  // The tapped viewer (touch layout), by identity. Read through `watchers`,
  // so a viewer who stops watching takes their name with them.
  const [selectedIdentity, setSelectedIdentity] = useState<string | null>(null);
  const selected = watchers.find((p) => p.identity === selectedIdentity) ?? null;
  const toggleSelected = useCallback(
    (identity: string) => setSelectedIdentity((current) => (current === identity ? null : identity)),
    [],
  );

  const [open, setOpen] = useState(false);
  const anchorRef = useRef<HTMLButtonElement>(null);
  const popoverRef = useRef<HTMLDivElement>(null);
  const portalContainer = usePortalContainer();
  const popoverId = useId();
  const { style } = useFloatingPosition(anchorRef, popoverRef, {
    placement: 'bottom',
    align: 'start',
    offset: 6,
    enabled: open,
  });

  const close = useCallback(() => {
    setOpen(false);
    setSelectedIdentity(null);
  }, []);

  useEffect(() => {
    if (!open) return;
    const handleMouseDown = (e: MouseEvent) => {
      const target = e.target as Node;
      // The badge owns its own toggle (see ScreenShareSettingsPopover).
      if (anchorRef.current?.contains(target)) return;
      if (popoverRef.current && !popoverRef.current.contains(target)) close();
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        close();
        anchorRef.current?.focus();
      }
    };
    document.addEventListener('mousedown', handleMouseDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handleMouseDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [open, close]);

  // React events bubble through portals to the tile, whose click focuses it
  // and whose right-click opens the stream menu: neither may fire from here.
  const stop = (e: React.SyntheticEvent) => e.stopPropagation();

  return (
    <>
      <button
        ref={anchorRef}
        type="button"
        data-testid="stream-watchers-badge"
        onClick={(e) => {
          e.stopPropagation();
          if (open) close();
          else setOpen(true);
        }}
        onContextMenu={stop}
        aria-label={t('stream.watchersLabel', { count })}
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-controls={open ? popoverId : undefined}
        title={t('stream.watchersLabel', { count })}
        tabIndex={interactive ? undefined : -1}
        className={`${interactive ? 'pointer-events-auto' : 'pointer-events-none'} flex-shrink-0 flex items-center gap-1 px-1.5 py-0.5 rounded bg-black/60 hover:bg-black/80 text-[11px] font-bold tabular-nums text-white/80 hover:text-white transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-primary`}
      >
        <EyeIcon size={12} />
        {count}
      </button>

      {open && createPortal(
        <div
          ref={popoverRef}
          id={popoverId}
          role="dialog"
          aria-label={t('stream.watchersTitle')}
          style={style}
          onClick={stop}
          onContextMenu={stop}
          onMouseDown={stop}
          className="w-max min-w-[200px] glass rounded-lg overflow-hidden"
        >
          <div className="px-3 py-2 border-b border-border-hard text-xs font-bold uppercase tracking-wider text-txt-tertiary">
            {t('stream.watchersHeading', { count })}
          </div>
          {count === 0 ? (
            <p className="px-3 py-3 text-[13px] text-txt-secondary">{t('stream.watchersEmpty')}</p>
          ) : (
            // Six 32px avatars per row with 6px gaps; at most two rows before
            // the grid scrolls: 2 × 32 + 6, plus 3px of padding on each side so
            // the scroll box does not clip a tapped avatar's ring (76px). The
            // gutter is kept so the columns do not shift when the scrollbar
            // appears.
            <>
              <ul className="mx-[9px] my-[7px] p-[3px] grid grid-cols-[repeat(6,32px)] gap-1.5 max-h-[76px] overflow-y-auto [scrollbar-gutter:stable]">
                {watchers.map((p) => (
                  <WatcherAvatar
                    key={p.identity}
                    participant={p}
                    touch={touch}
                    selected={selected?.identity === p.identity}
                    onSelect={toggleSelected}
                  />
                ))}
              </ul>
              {touch && selected && <SelectedWatcherName participant={selected} />}
            </>
          )}
        </div>,
        portalContainer,
      )}
    </>
  );
}
