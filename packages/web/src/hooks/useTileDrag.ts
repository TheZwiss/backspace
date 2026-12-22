import { useCallback, useEffect, useState, type DragEvent, type HTMLAttributes } from 'react';

/**
 * A private type, so a tile dropped on the chat composer inserts no text and
 * the file drop zones (`useFileDropZone`) do not take it for a file.
 */
const TILE_DRAG_TYPE = 'application/x-backspace-voice-tile';

/** An area of the stage layout a tile can be dropped on, beside the tiles themselves. */
export type TileZone = 'stage' | 'strip';

type DropTarget = `tile:${string}` | `zone:${TileZone}`;

type DragProps = Pick<
  HTMLAttributes<HTMLElement>,
  'draggable' | 'onDragStart' | 'onDragEnd' | 'onDragEnter' | 'onDragOver' | 'onDragLeave' | 'onDrop'
>;

interface UseTileDragOptions {
  enabled: boolean;
  /** Keys of the tiles on screen; a drag ends when its tile is no longer one of them. */
  tileKeys: string[];
  onDropOnTile: (draggedKey: string, targetKey: string) => void;
  onDropOnZone: (draggedKey: string, zone: TileZone) => void;
}

export interface TileDrag {
  tileProps: (key: string) => DragProps;
  zoneProps: (zone: TileZone) => DragProps;
  isDragged: (key: string) => boolean;
  isOverTile: (key: string) => boolean;
  isOverZone: (zone: TileZone) => boolean;
}

function isLeaving(e: DragEvent<HTMLElement>): boolean {
  return !(e.relatedTarget instanceof Node && e.currentTarget.contains(e.relatedTarget));
}

/** Native drag and drop of call tiles onto one another and onto the stage's two zones. */
export function useTileDrag({ enabled, tileKeys, onDropOnTile, onDropOnZone }: UseTileDragOptions): TileDrag {
  const [draggedKey, setDraggedKey] = useState<string | null>(null);
  const [dropTarget, setDropTarget] = useState<DropTarget | null>(null);

  const endDrag = useCallback(() => {
    setDraggedKey(null);
    setDropTarget(null);
  }, []);

  // `dragend` never reaches a tile that was removed mid-drag (its participant
  // left, or its share stopped).
  const draggedIsGone = draggedKey !== null && !tileKeys.includes(draggedKey);
  useEffect(() => {
    if (draggedIsGone) endDrag();
  }, [draggedIsGone, endDrag]);

  const dropProps = (target: DropTarget, drop: (dragged: string) => void): DragProps => {
    const accept = (e: DragEvent<HTMLElement>) => {
      if (draggedKey === null) return;
      e.preventDefault();
      // The innermost target wins: a tile inside a zone is dropped on, not the zone.
      e.stopPropagation();
      e.dataTransfer.dropEffect = 'move';
      setDropTarget(target);
    };
    return {
      // `dragover` alone is not enough: Chromium refuses a drop whose last event
      // was an unaccepted `dragenter`, and one fires whenever the element under a
      // still pointer changes, as the speaking ring makes it do on a live tile.
      onDragEnter: accept,
      onDragOver: accept,
      onDragLeave: (e) => {
        // The next target's `dragenter` comes first: clear only what is still ours.
        if (isLeaving(e)) setDropTarget((current) => (current === target ? null : current));
      },
      onDrop: (e) => {
        if (draggedKey === null) return;
        e.preventDefault();
        e.stopPropagation();
        // Ends here rather than on `dragend`: a drop between the stage and the
        // strip remounts the dragged tile, whose `dragend` is then lost.
        endDrag();
        drop(draggedKey);
      },
    };
  };

  return {
    tileProps: (key) => {
      if (!enabled) return {};
      return {
        draggable: true,
        onDragStart: (e) => {
          e.dataTransfer.effectAllowed = 'move';
          e.dataTransfer.setData(TILE_DRAG_TYPE, key); // Firefox starts no drag without data
          setDraggedKey(key);
        },
        onDragEnd: endDrag,
        ...dropProps(`tile:${key}`, (dragged) => {
          if (dragged !== key) onDropOnTile(dragged, key);
        }),
      };
    },
    zoneProps: (zone) =>
      enabled ? dropProps(`zone:${zone}`, (dragged) => onDropOnZone(dragged, zone)) : {},
    isDragged: (key) => draggedKey === key,
    isOverTile: (key) => draggedKey !== key && dropTarget === `tile:${key}`,
    isOverZone: (zone) => dropTarget === `zone:${zone}`,
  };
}
