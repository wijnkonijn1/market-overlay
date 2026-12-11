/**
 * Pure watchlist operations (create / rename / delete / reorder, and moving or
 * copying tickers between lists). Used by the renderer store; unit-tested.
 * Every function returns new arrays and never mutates its input.
 */
import type { TickerItem, Watchlist } from './types';

export const MAX_WATCHLIST_NAME = 40;

/** Id of the virtual "All" tab: every list, grouped per list. Never a real list id. */
export const ALL_LISTS_ID = '__all__';

export function isAllView(id: string | null | undefined): boolean {
  return id === ALL_LISTS_ID;
}

/** Lists shown for a view: one list, or all of them for the All tab. */
export function listsForView(lists: Watchlist[], activeId: string): Watchlist[] {
  if (isAllView(activeId)) return lists;
  const w = lists.find((x) => x.id === activeId);
  return w ? [w] : [];
}

/** Unique symbols shown in a view (fetch list). */
export function symbolsForView(lists: Watchlist[], activeId: string): string[] {
  return [...new Set(listsForView(lists, activeId).flatMap((w) => w.tickers.map((t) => t.symbol)))];
}

/** A valid active id: a real list, or All when that tab is enabled. */
export function validActiveId(lists: Watchlist[], activeId: string | undefined, showAll: boolean): string {
  if (activeId && isAllView(activeId) && showAll) return ALL_LISTS_ID;
  if (activeId && lists.some((w) => w.id === activeId)) return activeId;
  return lists[0]?.id ?? ALL_LISTS_ID;
}

export function cleanWatchlistName(name: string, fallback = 'Watchlist'): string {
  const n = String(name ?? '').replace(/\s+/g, ' ').trim().slice(0, MAX_WATCHLIST_NAME);
  return n || fallback;
}

/** "List 2", "List 3"… — first free number, so names stay unique. */
export function nextWatchlistName(lists: Watchlist[], base = 'List'): string {
  const taken = new Set(lists.map((w) => w.name.toLowerCase()));
  for (let i = lists.length + 1; i < lists.length + 100; i++) {
    const name = `${base} ${i}`;
    if (!taken.has(name.toLowerCase())) return name;
  }
  return `${base} ${Date.now()}`;
}

export function renameWatchlist(lists: Watchlist[], id: string, name: string): Watchlist[] {
  return lists.map((w) => (w.id === id ? { ...w, name: cleanWatchlistName(name, w.name) } : w));
}

/**
 * Delete a list. The last remaining list can't be deleted. When the active
 * list is deleted, its neighbour (the one to the left, else the right) becomes
 * active.
 */
export function deleteWatchlist(
  lists: Watchlist[],
  activeId: string,
  id: string
): { watchlists: Watchlist[]; activeWatchlistId: string } {
  const idx = lists.findIndex((w) => w.id === id);
  if (idx < 0 || lists.length <= 1) return { watchlists: lists, activeWatchlistId: activeId };
  const watchlists = lists.filter((w) => w.id !== id);
  let activeWatchlistId = activeId;
  if (isAllView(activeId)) return { watchlists, activeWatchlistId };
  if (activeId === id || !watchlists.some((w) => w.id === activeId)) {
    activeWatchlistId = watchlists[Math.max(0, idx - 1)].id;
  }
  return { watchlists, activeWatchlistId };
}

/** Move a list one place left (-1) or right (+1). */
export function shiftWatchlist(lists: Watchlist[], id: string, dir: -1 | 1): Watchlist[] {
  const i = lists.findIndex((w) => w.id === id);
  const j = i + dir;
  if (i < 0 || j < 0 || j >= lists.length) return lists;
  const out = lists.slice();
  [out[i], out[j]] = [out[j], out[i]];
  return out;
}

/** Move the ticker at `from` to position `to` inside one list. */
export function reorderTicker(lists: Watchlist[], listId: string, from: number, to: number): Watchlist[] {
  return lists.map((w) => {
    if (w.id !== listId) return w;
    if (from < 0 || from >= w.tickers.length || from === to) return w;
    const tickers = w.tickers.slice();
    const [item] = tickers.splice(from, 1);
    tickers.splice(Math.max(0, Math.min(to, tickers.length)), 0, item);
    return { ...w, tickers };
  });
}

/**
 * Copy (or move) a ticker from one list to another. A ticker already in the
 * target list is not duplicated; with `move` it is still removed from the source.
 */
export function transferTicker(
  lists: Watchlist[],
  fromId: string,
  toId: string,
  symbol: string,
  mode: 'copy' | 'move'
): Watchlist[] {
  if (fromId === toId) return lists;
  const src = lists.find((w) => w.id === fromId);
  const item: TickerItem | undefined = src?.tickers.find((t) => t.symbol === symbol);
  if (!item || !lists.some((w) => w.id === toId)) return lists;
  return lists.map((w) => {
    if (w.id === toId) {
      if (w.tickers.some((t) => t.symbol === symbol)) return w;
      return { ...w, tickers: [...w.tickers, { ...item }] };
    }
    if (w.id === fromId && mode === 'move') {
      return { ...w, tickers: w.tickers.filter((t) => t.symbol !== symbol) };
    }
    return w;
  });
}

/** Ctrl+Tab style cycling; the All tab (first) takes part when enabled. */
export function adjacentWatchlistId(lists: Watchlist[], activeId: string, dir: -1 | 1, includeAll = false): string {
  const ids = [...(includeAll ? [ALL_LISTS_ID] : []), ...lists.map((w) => w.id)];
  if (!ids.length) return activeId;
  const i = Math.max(0, ids.indexOf(activeId));
  return ids[(i + dir + ids.length) % ids.length];
}
