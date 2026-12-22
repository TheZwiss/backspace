import React, { useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { VoiceUser } from './VoiceUser';
import { StreamTile } from './StreamTile';
import { useVoiceStore } from '../../stores/voiceStore';
import { deriveGridTiles } from '../../hooks/useLiveKit';
import { useTileDrag, type TileZone } from '../../hooks/useTileDrag';
import type { ParticipantInfo, GridTile } from '../../hooks/useLiveKit';
import { useTrackStats } from '../../hooks/useTrackStats';
import { VOICE_CHROME_ATTR } from '../../hooks/usePointerReveal';
import type { ContextMenuItem } from '../../stores/contextMenuStore';
import { TileGrid } from './TileGrid';
import { VoiceStage } from './VoiceStage';
import { MembersStrip, fullscreenChromeFadeClass } from './MembersStrip';
import { moveTile, orderTiles, resolveStagedKeys, swapTileOrder, swapTiles } from '../../utils/tileArrangement';

interface VoiceGridProps {
  participants: ParticipantInfo[];
  fullscreen?: boolean;
  chromeRevealed?: boolean;
  /**
   * Follow `voiceStore.voiceLayout` and let the user move tiles. Off by
   * default: only a layout that also shows `VoiceLayoutButton` turns it on,
   * and native drag and drop does not work by touch.
   */
  arrangeable?: boolean;
}

export function VoiceGrid({ participants, fullscreen = false, chromeRevealed = true, arrangeable = false }: VoiceGridProps) {
  const { t } = useTranslation(['voice', 'common']);
  const focusedParticipantId = useVoiceStore((s) => s.focusedParticipantId);
  const setFocusedParticipant = useVoiceStore((s) => s.setFocusedParticipant);
  const watchingStreams = useVoiceStore((s) => s.watchingStreams);
  const [stripHidden, setStripHidden] = useState(fullscreen);

  const layout = useVoiceStore((s) => (arrangeable ? s.voiceLayout : 'grid'));
  const { tileOrder, stagedTiles } = useVoiceStore((s) => s.tileArrangement);
  const setTileArrangement = useVoiceStore((s) => s.setTileArrangement);

  const tiles = useMemo(() => {
    const derived = deriveGridTiles(participants);
    return arrangeable ? orderTiles(derived, tileOrder) : derived;
  }, [participants, arrangeable, tileOrder]);
  const shouldCollectStreamStats = tiles.some((tile) =>
    tile.kind === 'stream'
    && (tile.participant.isLocal || watchingStreams.has(tile.participant.userId)),
  );
  // One WebRTC poller feeds every stream tile. Running useTrackStats inside
  // each tile multiplied full PeerConnection scans by the number of streams.
  const streamStats = useTrackStats(shouldCollectStreamStats);

  const focusedTile = focusedParticipantId
    ? tiles.find((t) => t.key === focusedParticipantId)
    : undefined;

  const handleDropOnTile = (dragged: string, target: string) => {
    if (layout !== 'grid' && !focusedTile) {
      setTileArrangement(swapTiles(tiles, stagedTiles, dragged, target));
      return;
    }
    setTileArrangement({ tileOrder: swapTileOrder(tiles, dragged, target) });
    // Trading places with the focused tile hands it the large view.
    if (focusedTile?.key === dragged) setFocusedParticipant(target);
    else if (focusedTile?.key === target) setFocusedParticipant(dragged);
  };

  const handleDropOnZone = (dragged: string, zone: TileZone) => {
    setTileArrangement(moveTile(tiles, stagedTiles, dragged, zone));
  };

  const drag = useTileDrag({
    enabled: arrangeable,
    tileKeys: tiles.map((tile) => tile.key),
    onDropOnTile: handleDropOnTile,
    onDropOnZone: handleDropOnZone,
  });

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

  const stagedKeys = layout !== 'grid' && !focusedTile ? resolveStagedKeys(tiles, stagedTiles) : null;

  /** On the stage layout, the right-click way to do what dragging between its zones does. */
  const stageMenuItem = (tile: GridTile): ContextMenuItem | undefined => {
    if (!stagedKeys) return undefined;
    const isStaged = stagedKeys.has(tile.key);
    return {
      key: 'stage-toggle',
      type: 'action',
      label: isStaged ? t('voice:layout.moveToStrip') : t('voice:layout.moveToStage'),
      onClick: () => setTileArrangement(moveTile(tiles, stagedTiles, tile.key, isStaged ? 'strip' : 'stage')),
    };
  };

  // Render a single tile polymorphically
  const renderTile = (tile: GridTile, opts?: { large?: boolean; edgeToEdge?: boolean; chromeVisible?: boolean }) =>
    tile.kind === 'user' ? (
      <VoiceUser
        tile={tile}
        large={opts?.large}
        edgeToEdge={opts?.edgeToEdge}
        chromeVisible={opts?.chromeVisible}
        layoutMenuItem={stageMenuItem(tile)}
      />
    ) : (
      <StreamTile
        tile={tile}
        large={opts?.large}
        edgeToEdge={opts?.edgeToEdge}
        chromeVisible={opts?.chromeVisible}
        stats={streamStats}
        layoutMenuItem={stageMenuItem(tile)}
      />
    );

  /**
   * Drag feedback for a tile's wrapper. Avatars let the pointer through so that
   * a drag starting on one moves the tile and not the picture. The drop ring sits
   * outside the tile, clear of its speaking ring.
   */
  const dragClass = (tile: GridTile, hoverClassName: string) =>
    `[&_img]:pointer-events-none ${drag.isDragged(tile.key) ? 'opacity-40' : hoverClassName} ${
      drag.isOverTile(tile.key) ? 'ring-4 ring-accent-primary ring-offset-[3px] ring-offset-surface-base rounded-xl' : ''
    }`;

  /**
   * On the stage, a button inside a tile ("Watch Stream") only does its own
   * job. Focusing the tile as well, as the grid does, would leave the stage
   * the user is filling with several streams.
   */
  const isStageButtonPress = (e: React.MouseEvent) =>
    stagedKeys !== null && e.target instanceof Element && e.target.closest('button') !== null;

  const renderCell = (tile: GridTile) => (
    <div
      key={tile.key}
      {...drag.tileProps(tile.key)}
      onClick={(e) => {
        if (!isStageButtonPress(e)) setFocusedParticipant(tile.key);
      }}
      className={`cursor-pointer transition-opacity ${dragClass(tile, 'hover:opacity-90')}`}
    >
      {renderTile(tile)}
    </div>
  );

  const renderStrip = (stripTiles: GridTile[], side: boolean) => (
    <MembersStrip
      tiles={stripTiles}
      side={side}
      hidden={stripHidden}
      onHiddenChange={setStripHidden}
      fullscreen={fullscreen}
      chromeRevealed={chromeRevealed}
      drag={drag}
      isDropZone={stagedKeys !== null}
      renderThumbnail={(tile, sizeClassName) => (
        <div
          key={tile.key}
          {...drag.tileProps(tile.key)}
          onClick={(e) => {
            if (!isStageButtonPress(e)) setFocusedParticipant(tile.key);
          }}
          className={`${sizeClassName} cursor-pointer transition-opacity ${dragClass(tile, 'hover:opacity-80')}`}
        >
          {renderTile(tile)}
        </div>
      )}
    />
  );

  // Focus mode: one large tile + bottom strip
  if (focusedTile) {
    const otherTiles = tiles.filter((t) => t.key !== focusedParticipantId);
    const returnsToGrid = layout === 'grid';

    return (
      <div className="flex-1 flex flex-col overflow-hidden relative">
        {/* Main focused view */}
        <div
          data-testid="focused-tile-container"
          {...drag.tileProps(focusedTile.key)}
          className={`flex-1 min-h-0 cursor-pointer relative ${fullscreen ? 'p-0 bg-black' : 'p-2'} ${dragClass(focusedTile, '')}`}
          onClick={() => setFocusedParticipant(null)}
          title={fullscreen ? undefined : t(returnsToGrid ? 'voice:grid.returnToGridHint' : 'voice:layout.returnToStageHint')}
        >
          {renderTile(focusedTile, {
            large: true,
            edgeToEdge: fullscreen,
            chromeVisible: !fullscreen || chromeRevealed,
          })}
          {/* Grid button — top-right; in fullscreen sit below the h-12 voice header overlay so it never collides with revealed header chrome */}
          <button
            onClick={(e) => {
              e.stopPropagation();
              setFocusedParticipant(null);
            }}
            {...(fullscreen ? { [VOICE_CHROME_ATTR]: '' } : {})}
            className={`absolute ${fullscreen ? 'top-14 right-3 z-30' : 'top-4 right-4 z-20'} h-7 px-3 bg-black/60 hover:bg-black/80 rounded-lg flex items-center gap-2 text-white/70 hover:text-white transition-all duration-300 ease-out ${fullscreen ? fullscreenChromeFadeClass(chromeRevealed) : ''}`}
            title={t(returnsToGrid ? 'voice:grid.backToGrid' : 'voice:layout.backToStage')}
          >
            <svg
              width="16"
              height="16"
              viewBox="0 0 24 24"
              fill="currentColor"
            >
              <path d="M3 3h8v8H3V3zm0 10h8v8H3v-8zm10-10h8v8h-8V3zm0 10h8v8h-8v-8z" />
            </svg>
            <span className="text-xs font-medium">{t(returnsToGrid ? 'voice:grid.gridButton' : 'voice:layout.stage')}</span>
          </button>
        </div>

        {otherTiles.length > 0 && renderStrip(otherTiles, false)}
      </div>
    );
  }

  if (stagedKeys) {
    const side = layout === 'stage-side';
    const stripTiles = tiles.filter((tile) => !stagedKeys.has(tile.key));
    return (
      <VoiceStage
        tiles={tiles.filter((tile) => stagedKeys.has(tile.key))}
        side={side}
        drag={drag}
        renderCell={renderCell}
        strip={stripTiles.length > 0 ? renderStrip(stripTiles, side) : null}
      />
    );
  }

  return <TileGrid count={tiles.length}>{tiles.map(renderCell)}</TileGrid>;
}
