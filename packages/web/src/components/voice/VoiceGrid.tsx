import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { VoiceUser } from './VoiceUser';
import { StreamTile } from './StreamTile';
import { useVoiceStore } from '../../stores/voiceStore';
import { deriveGridTiles } from '../../hooks/useLiveKit';
import { useGridLayout } from '../../hooks/useGridLayout';
import type { ParticipantInfo, GridTile, StreamTile as StreamGridTile } from '../../hooks/useLiveKit';
import { useTrackStats } from '../../hooks/useTrackStats';
import { VOICE_CHROME_ATTR } from '../../hooks/usePointerReveal';
import { toggleStreamFullscreen } from '../../utils/voiceActions';

interface VoiceGridProps {
  participants: ParticipantInfo[];
  fullscreen?: boolean;
  chromeRevealed?: boolean;
  /**
   * Offer per-stream fullscreen: a corner button on every watched remote
   * stream, and double-click on it. Off by default; only the desktop layout,
   * which owns the voice container the Fullscreen API acts on, turns it on.
   */
  streamFullscreen?: boolean;
}

/**
 * How long a single click on a fullscreen-capable focused stream waits
 * before returning to the grid. That click may be the first half of a
 * double-click toggling fullscreen; acting on it at once would flash the grid
 * before the second click lands. Clicks elsewhere are never delayed.
 */
export const FOCUSED_STREAM_CLICK_DELAY_MS = 300;

/**
 * A tile can go fullscreen on its own when it is a remote screen share the
 * viewer is watching and its video is live. Own streams and streams not yet
 * joined show a placeholder, which there is nothing to enlarge in.
 */
function canFullscreenStream(tile: GridTile, watchingStreams: Set<string>): tile is StreamGridTile {
  return tile.kind === 'stream'
    && !tile.participant.isLocal
    && watchingStreams.has(tile.participant.userId)
    && tile.screenTrack?.readyState === 'live';
}

function FullscreenIcon({ exit, size }: { exit: boolean; size: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
      {exit
        ? <path d="M5 16h3v3h2v-5H5v2zm3-8H5v2h5V5H8v3zm6 11h2v-3h3v-2h-5v5zm2-11V5h-2v5h5V8h-3z" />
        : <path d="M7 14H5v5h5v-2H7v-3zm-2-4h2V7h3V5H5v5zm12 7h-3v2h5v-5h-2v3zM14 5v2h3v3h2V5h-5z" />}
    </svg>
  );
}

export function VoiceGrid({ participants, fullscreen = false, chromeRevealed = true, streamFullscreen = false }: VoiceGridProps) {
  const { t } = useTranslation(['voice', 'common']);
  const focusedParticipantId = useVoiceStore((s) => s.focusedParticipantId);
  const setFocusedParticipant = useVoiceStore((s) => s.setFocusedParticipant);
  const watchingStreams = useVoiceStore((s) => s.watchingStreams);
  const [stripHidden, setStripHidden] = useState(fullscreen);

  // Delayed "return to grid" from a click on a fullscreen-capable focused
  // stream (see FOCUSED_STREAM_CLICK_DELAY_MS).
  const pendingUnfocusRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  // Set when a fullscreen button press opened the current click sequence. The
  // second click of a double-click on that button usually lands on the tile
  // (the button moves when the layout changes) and must not toggle back.
  const buttonOpenedSequenceRef = useRef(false);

  const cancelPendingUnfocus = useCallback(() => {
    if (pendingUnfocusRef.current !== null) {
      clearTimeout(pendingUnfocusRef.current);
      pendingUnfocusRef.current = null;
    }
  }, []);

  // A pending return to the grid belongs to the tile it was scheduled on: a
  // focus change (Grid button, strip click, stream ended) or unmount drops it.
  useEffect(() => cancelPendingUnfocus, [focusedParticipantId, cancelPendingUnfocus]);

  /**
   * True when this click is the second click of a double-click that should
   * toggle fullscreen. The browser counts clicks in `detail` (1, 2, 3...),
   * across re-renders as long as the pointer stays put, which is what lets
   * the second click land on the focused view the first click just opened.
   * A first click clears the button flag: a new sequence has started.
   */
  const isFullscreenDoubleClick = (e: React.MouseEvent): boolean => {
    if (e.detail <= 1) {
      buttonOpenedSequenceRef.current = false;
      return false;
    }
    return e.detail === 2 && !buttonOpenedSequenceRef.current;
  };

  const handleFullscreenButton = (e: React.MouseEvent<HTMLButtonElement>, tileKey: string) => {
    // Never let the press reach the tile's own click handling.
    e.stopPropagation();
    // A further click of a multi-click on the button itself: the first
    // click already toggled.
    if (e.detail > 1) return;
    // Mouse presses (detail 1) release focus so `focus-within` does not pin
    // the fullscreen chrome open; keyboard activation (detail 0) keeps it.
    if (e.detail === 1) e.currentTarget.blur();
    buttonOpenedSequenceRef.current = e.detail === 1;
    cancelPendingUnfocus();
    toggleStreamFullscreen(tileKey);
  };

  const handleGridTileClick = (e: React.MouseEvent, tile: GridTile) => {
    if (streamFullscreen && isFullscreenDoubleClick(e) && canFullscreenStream(tile, watchingStreams)) {
      toggleStreamFullscreen(tile.key);
      return;
    }
    setFocusedParticipant(tile.key);
  };

  const handleFocusedTileClick = (e: React.MouseEvent, tile: GridTile) => {
    if (!streamFullscreen || !canFullscreenStream(tile, watchingStreams)) {
      setFocusedParticipant(null);
      return;
    }
    if (isFullscreenDoubleClick(e)) {
      cancelPendingUnfocus();
      toggleStreamFullscreen(tile.key);
      return;
    }
    // Third and later clicks, or the second click after a button press.
    if (e.detail > 1) {
      cancelPendingUnfocus();
      return;
    }
    cancelPendingUnfocus();
    const tileKey = tile.key;
    pendingUnfocusRef.current = setTimeout(() => {
      pendingUnfocusRef.current = null;
      if (useVoiceStore.getState().focusedParticipantId === tileKey) {
        setFocusedParticipant(null);
      }
    }, FOCUSED_STREAM_CLICK_DELAY_MS);
  };

  const tiles = useMemo(() => deriveGridTiles(participants), [participants]);
  const shouldCollectStreamStats = tiles.some((tile) =>
    tile.kind === 'stream'
    && (tile.participant.isLocal || watchingStreams.has(tile.participant.userId)),
  );
  // One WebRTC poller feeds every stream tile. Running useTrackStats inside
  // each tile multiplied full PeerConnection scans by the number of streams.
  const streamStats = useTrackStats(shouldCollectStreamStats);

  const { cols, tileWidth, tileHeight, ref: gridRef } = useGridLayout(tiles.length);

  // Reset strip visibility when focus target or fullscreen mode changes:
  // entering fullscreen defaults to hiding the strip for an unobstructed view;
  // exiting fullscreen restores it.
  useEffect(() => {
    setStripHidden(fullscreen);
  }, [focusedParticipantId, fullscreen]);

  // Unfocus if the focused stream tile no longer exists
  useEffect(() => {
    const currentStreamKeys = new Set(
      tiles
        .filter(
          (t): t is GridTile & { kind: 'stream' } =>
            t.kind === 'stream' && t.screenTrack?.readyState === 'live',
        )
        .map((t) => t.key),
    );

    if (
      focusedParticipantId &&
      focusedParticipantId.endsWith(':stream') &&
      !currentStreamKeys.has(focusedParticipantId)
    ) {
      setFocusedParticipant(null);
    }
  }, [tiles, focusedParticipantId, setFocusedParticipant]);

  if (tiles.length === 0) {
    return (
      <div className="flex-1 flex items-center justify-center">
        <div className="text-center">
          <svg
            width="48"
            height="48"
            viewBox="0 0 24 24"
            fill="currentColor"
            className="text-txt-tertiary/40 mx-auto mb-3"
          >
            <path d="M11 5L6 9H2V15H6L11 19V5ZM15.54 8.46C16.48 9.4 17 10.67 17 12S16.48 14.6 15.54 15.54L14.12 14.12C14.69 13.55 15 12.79 15 12S14.69 10.45 14.12 9.88L15.54 8.46Z" />
          </svg>
          <p className="text-txt-tertiary text-sm">
            {t('voice:grid.waitingForOthers')}
          </p>
        </div>
      </div>
    );
  }

  const focusedTile = focusedParticipantId
    ? tiles.find((t) => t.key === focusedParticipantId)
    : null;

  // Render a single tile polymorphically
  const renderTile = (tile: GridTile, opts?: { large?: boolean; edgeToEdge?: boolean; chromeVisible?: boolean; hasFullscreenAction?: boolean }) =>
    tile.kind === 'user' ? (
      <VoiceUser
        tile={tile}
        large={opts?.large}
        edgeToEdge={opts?.edgeToEdge}
        chromeVisible={opts?.chromeVisible}
      />
    ) : (
      <StreamTile
        tile={tile}
        large={opts?.large}
        edgeToEdge={opts?.edgeToEdge}
        chromeVisible={opts?.chromeVisible}
        stats={streamStats}
        hasFullscreenAction={opts?.hasFullscreenAction}
      />
    );

  // Focus mode: one large tile + bottom strip
  if (focusedTile) {
    const otherTiles = tiles.filter((t) => t.key !== focusedParticipantId);
    const focusedFullscreenAction = streamFullscreen && canFullscreenStream(focusedTile, watchingStreams);
    const fullscreenLabel = fullscreen ? t('voice:controls.exitFullscreen') : t('voice:controls.fullscreen');
    const fullscreenChromeFade = chromeRevealed
      ? 'opacity-100'
      : 'opacity-0 pointer-events-none focus-within:opacity-100 focus-within:pointer-events-auto [@media(hover:none)]:opacity-100 [@media(hover:none)]:pointer-events-auto [@media(any-pointer:coarse)]:opacity-100 [@media(any-pointer:coarse)]:pointer-events-auto';
    const membersToggleButton = (
      <button
        onClick={(e) => {
          e.stopPropagation();
          setStripHidden(!stripHidden);
        }}
        className="px-4 py-1 bg-black/60 hover:bg-black/80 rounded-full flex items-center gap-2 text-white/75 hover:text-white transition-colors text-xs backdrop-blur-sm"
        title={stripHidden ? t('voice:grid.showMembers') : t('voice:grid.hideMembers')}
      >
        <svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor">
          {stripHidden
            ? <path d="M7 14l5-5 5 5z" />
            : <path d="M7 10l5 5 5-5z" />
          }
        </svg>
        <svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor">
          <path d="M14 8.00598C14 10.211 12.206 12.006 10 12.006C7.795 12.006 6 10.211 6 8.00598C6 5.80098 7.794 4.00598 10 4.00598C12.206 4.00598 14 5.80098 14 8.00598ZM2 19.006C2 15.473 5.29 13.006 10 13.006C14.711 13.006 18 15.473 18 19.006V20.006H2V19.006ZM20 20.006H22V19.006C22 16.451 20.178 14.471 17.532 13.471C19.461 14.601 20 16.561 20 19.006V20.006Z" />
        </svg>
        <span>{stripHidden ? t('voice:grid.showMembers') : t('voice:grid.hideMembers')}</span>
      </button>
    );

    return (
      <div className="flex-1 flex flex-col overflow-hidden relative">
        {/* Main focused view */}
        <div
          data-testid="focused-tile-container"
          className={`flex-1 min-h-0 cursor-pointer relative ${fullscreen ? 'p-0 bg-black' : 'p-2'}`}
          onClick={(e) => handleFocusedTileClick(e, focusedTile)}
          title={fullscreen ? undefined : t('voice:grid.returnToGridHint')}
        >
          {renderTile(focusedTile, {
            large: true,
            edgeToEdge: fullscreen,
            chromeVisible: !fullscreen || chromeRevealed,
            hasFullscreenAction: focusedFullscreenAction,
          })}
          {/* Corner actions — top-right; in fullscreen they sit below the h-12 voice header overlay so they never collide with revealed header chrome */}
          <div
            data-testid="focused-tile-actions"
            {...(fullscreen ? { [VOICE_CHROME_ATTR]: '' } : {})}
            className={`absolute ${fullscreen ? 'top-14 right-3 z-30' : 'top-4 right-4 z-20'} flex items-center gap-2 transition-opacity duration-300 ease-out ${fullscreen ? fullscreenChromeFade : ''}`}
          >
            {focusedFullscreenAction && (
              <button
                onClick={(e) => handleFullscreenButton(e, focusedTile.key)}
                className="h-7 w-7 bg-black/60 hover:bg-black/80 rounded-lg flex items-center justify-center text-white/70 hover:text-white transition-colors"
                title={fullscreenLabel}
                aria-label={fullscreenLabel}
              >
                <FullscreenIcon exit={fullscreen} size={16} />
              </button>
            )}
            <button
              onClick={(e) => {
                e.stopPropagation();
                setFocusedParticipant(null);
              }}
              className="h-7 px-3 bg-black/60 hover:bg-black/80 rounded-lg flex items-center gap-2 text-white/70 hover:text-white transition-colors"
              title={t('voice:grid.backToGrid')}
            >
              <svg
                width="16"
                height="16"
                viewBox="0 0 24 24"
                fill="currentColor"
              >
                <path d="M3 3h8v8H3V3zm0 10h8v8H3v-8zm10-10h8v8h-8V3zm0 10h8v8h-8v-8z" />
              </svg>
              <span className="text-xs font-medium">{t('voice:grid.gridButton')}</span>
            </button>
          </div>
        </div>

        {/* Single toggle wrapper so the button stays mounted (preserving focus)
            across fullscreen expand/collapse transitions. When collapsed in
            fullscreen it floats above VoiceControlBar and auto-hides with
            chromeRevealed; when expanded (or docked) it sits in normal flex
            flow so the focused video shrinks cleanly above the strip. */}
        {otherTiles.length > 0 && (
          <div
            data-testid={fullscreen && stripHidden ? 'fullscreen-members-overlay' : 'members-toggle-bar'}
            {...(fullscreen && stripHidden ? { [VOICE_CHROME_ATTR]: '' } : {})}
            className={
              fullscreen && stripHidden
                ? `absolute bottom-24 left-1/2 -translate-x-1/2 z-20 transition-opacity duration-300 ease-out ${fullscreenChromeFade}`
                : `flex justify-center flex-shrink-0 py-1 ${fullscreen ? 'bg-black' : ''}`
            }
          >
            {membersToggleButton}
          </div>
        )}

        {/* Reserve the h-24 bottom band owned by the floating VoiceControlBar
            in fullscreen (`mb-24`) so the call controls never overlap or
            intercept clicks on the center thumbnails of the member strip. */}
        {!stripHidden && otherTiles.length > 0 && (
          <div
            data-testid="members-strip"
            className={`h-[120px] max-h-[calc(20*var(--app-vh))] min-h-[80px] flex-shrink-0 flex items-center justify-center gap-2 p-2 overflow-x-auto no-scrollbar ${
              fullscreen ? 'bg-surface-base/90 mb-24' : 'bg-surface-base/50'
            }`}
          >
            {otherTiles.map((t) => (
              <div
                key={t.key}
                onClick={() => setFocusedParticipant(t.key)}
                className="h-full aspect-video flex-shrink-0 cursor-pointer hover:opacity-80 transition-opacity"
              >
                {renderTile(t)}
              </div>
            ))}
          </div>
        )}
      </div>
    );
  }

  // Default grid mode — container-aware layout via ResizeObserver
  return (
    <div ref={gridRef} className="flex-1 overflow-hidden min-h-0">
      <div
        className="grid h-full w-full"
        style={{
          gridTemplateColumns: `repeat(${cols}, ${tileWidth}px)`,
          gridAutoRows: `${tileHeight}px`,
          gap: '8px',
          justifyContent: 'center',
          alignContent: 'center',
        }}
      >
        {tiles.map((tile) => {
          const fullscreenAction = streamFullscreen && canFullscreenStream(tile, watchingStreams);
          return (
            <div
              key={tile.key}
              onClick={(e) => handleGridTileClick(e, tile)}
              className="relative group/tile cursor-pointer hover:opacity-90 transition-opacity"
            >
              {renderTile(tile, { hasFullscreenAction: fullscreenAction })}
              {/* Fullscreen — top-right of a watched remote stream, shown on
                  hover (always on touch-capable pointers, and on keyboard focus). */}
              {fullscreenAction && (
                <button
                  onClick={(e) => handleFullscreenButton(e, tile.key)}
                  className="absolute top-2 right-2 z-10 h-6 w-6 bg-black/60 hover:bg-black/80 rounded-md flex items-center justify-center text-white/80 hover:text-white transition-opacity duration-200 opacity-0 group-hover/tile:opacity-100 focus-visible:opacity-100 [@media(hover:none)]:opacity-100 [@media(any-pointer:coarse)]:opacity-100"
                  title={t('voice:controls.fullscreen')}
                  aria-label={t('voice:controls.fullscreen')}
                >
                  <FullscreenIcon exit={false} size={14} />
                </button>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}
