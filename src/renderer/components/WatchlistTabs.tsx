import React, { useEffect, useRef, useState } from 'react';
import { useAppStore } from '../store/appStore';
import { refreshQuotes } from '../services/marketService';
import { MAX_WATCHLIST_NAME } from '../../shared/watchlistOps';

/** dataTransfer type used when dragging a ticker row (rows → tabs / rows). */
export const TICKER_DRAG_TYPE = 'application/x-market-overlay-ticker';

function RenameInput({ id, initial }: { id: string; initial: string }) {
  const renameWatchlist = useAppStore((s) => s.renameWatchlist);
  const setRenaming = useAppStore((s) => s.setRenamingWatchlist);
  const [value, setValue] = useState(initial);
  const ref = useRef<HTMLInputElement>(null);
  const done = useRef(false);
  useEffect(() => {
    ref.current?.focus();
    ref.current?.select();
  }, []);
  const commit = (save: boolean) => {
    if (done.current) return;
    done.current = true;
    if (save) renameWatchlist(id, value);
    setRenaming(null);
  };
  return (
    <input
      ref={ref}
      className="tab tab-input"
      aria-label="Watchlist name"
      value={value}
      maxLength={MAX_WATCHLIST_NAME}
      size={Math.max(4, Math.min(value.length + 1, 18))}
      onChange={(e) => setValue(e.target.value)}
      onKeyDown={(e) => {
        if (e.key === 'Enter') commit(true);
        else if (e.key === 'Escape') commit(false);
        e.stopPropagation();
      }}
      onBlur={() => commit(true)}
    />
  );
}

/**
 * Watchlist tabs: click to switch, double-click to rename, right-click for
 * rename / move / delete, "+" for a new list. Ticker rows can be dropped on a
 * tab: drop = move, Ctrl+drop = copy.
 */
export function WatchlistTabs() {
  const watchlists = useAppStore((s) => s.watchlists);
  const activeId = useAppStore((s) => s.activeWatchlistId);
  const setActive = useAppStore((s) => s.setActiveWatchlist);
  const createWatchlist = useAppStore((s) => s.createWatchlist);
  const deleteWatchlist = useAppStore((s) => s.deleteWatchlist);
  const moveWatchlist = useAppStore((s) => s.moveWatchlist);
  const transferTicker = useAppStore((s) => s.transferTicker);
  const setSort = useAppStore((s) => s.setWatchlistSort);
  const renamingId = useAppStore((s) => s.renamingWatchlistId);
  const setRenaming = useAppStore((s) => s.setRenamingWatchlist);
  const [dropId, setDropId] = useState<string | null>(null);
  const activeRef = useRef<HTMLButtonElement>(null);

  // Keep the active tab visible when the strip scrolls (narrow docks, many lists).
  useEffect(() => {
    activeRef.current?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  }, [activeId]);

  const select = (id: string) => {
    if (id === activeId) return;
    setActive(id);
    void refreshQuotes(true);
  };

  const addList = () => {
    const id = createWatchlist();
    setRenaming(id);
  };

  const onContextMenu = async (e: React.MouseEvent, index: number) => {
    e.preventDefault();
    const w = watchlists[index];
    const res = await window.marketOverlay?.showWatchlistContextMenu?.({
      id: w.id,
      name: w.name,
      tickerCount: w.tickers.length,
      canMoveLeft: index > 0,
      canMoveRight: index < watchlists.length - 1,
      canDelete: watchlists.length > 1,
      sort: w.sort,
    });
    if (!res) return;
    if (res.action === 'rename') setRenaming(w.id);
    else if (res.action === 'left') moveWatchlist(w.id, -1);
    else if (res.action === 'right') moveWatchlist(w.id, 1);
    else if (res.action === 'new') addList();
    else if (res.action === 'sort') setSort(w.id, res.sort);
    else if (res.action === 'delete') {
      const wasActive = w.id === activeId;
      deleteWatchlist(w.id);
      if (wasActive) void refreshQuotes(true);
    }
  };

  const isTickerDrag = (e: React.DragEvent) => e.dataTransfer.types.includes(TICKER_DRAG_TYPE);

  return (
    <div className="tabs no-drag" role="tablist">
      {watchlists.map((w, i) =>
        w.id === renamingId ? (
          <RenameInput key={w.id} id={w.id} initial={w.name} />
        ) : (
          <button
            key={w.id}
            ref={w.id === activeId ? activeRef : undefined}
            type="button"
            role="tab"
            aria-selected={w.id === activeId}
            className={`tab ${w.id === activeId ? 'active' : ''} ${dropId === w.id ? 'drop' : ''}`}
            title={`${w.tickers.length} ticker${w.tickers.length === 1 ? '' : 's'}${i < 9 ? ` · Ctrl+${i + 1}` : ''}\nDouble-click: rename · Right-click: more`}
            onClick={() => select(w.id)}
            onDoubleClick={() => setRenaming(w.id)}
            onContextMenu={(e) => void onContextMenu(e, i)}
            onDragOver={(e) => {
              if (!isTickerDrag(e) || w.id === activeId) return;
              e.preventDefault();
              e.dataTransfer.dropEffect = e.ctrlKey ? 'copy' : 'move';
              setDropId(w.id);
            }}
            onDragLeave={() => setDropId((d) => (d === w.id ? null : d))}
            onDrop={(e) => {
              setDropId(null);
              const symbol = e.dataTransfer.getData(TICKER_DRAG_TYPE);
              if (!symbol || w.id === activeId) return;
              e.preventDefault();
              transferTicker(symbol, w.id, e.ctrlKey ? 'copy' : 'move');
            }}
          >
            {w.name}
          </button>
        )
      )}
      <button type="button" className="tab tab-add" title="New watchlist" aria-label="New watchlist" onClick={addList}>
        +
      </button>
    </div>
  );
}
