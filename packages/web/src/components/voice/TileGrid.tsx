import React, { type CSSProperties } from 'react';
import { useGridLayout } from '../../hooks/useGridLayout';

interface TileGridProps {
  count: number;
  /** Centres an incomplete last row instead of starting it on the left. */
  centerLastRow?: boolean;
  children: React.ReactNode;
}

/** Equal 16:9 cells, as large as the container allows for `count` of them. */
export function TileGrid({ count, centerLastRow = false, children }: TileGridProps) {
  const { cols, tileWidth, tileHeight, ref } = useGridLayout(count);

  if (centerLastRow) {
    const cellSize: Record<string, string> = { '--cell-w': `${tileWidth}px`, '--cell-h': `${tileHeight}px` };
    return (
      <div ref={ref} className="flex-1 overflow-hidden min-h-0 min-w-0">
        <div
          className="flex flex-wrap justify-center content-center gap-[8px] h-full mx-auto [&>*]:w-[var(--cell-w)] [&>*]:h-[var(--cell-h)] [&>*]:flex-shrink-0"
          style={{ ...cellSize, width: `${cols * tileWidth + (cols - 1) * 8}px` } as CSSProperties}
        >
          {children}
        </div>
      </div>
    );
  }

  return (
    <div ref={ref} className="flex-1 overflow-hidden min-h-0 min-w-0">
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
        {children}
      </div>
    </div>
  );
}
