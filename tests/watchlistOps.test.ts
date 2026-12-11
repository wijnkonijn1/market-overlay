import { describe, it, expect } from 'vitest';
import {
  cleanWatchlistName,
  nextWatchlistName,
  renameWatchlist,
  deleteWatchlist,
  shiftWatchlist,
  reorderTicker,
  transferTicker,
  adjacentWatchlistId,
  MAX_WATCHLIST_NAME,
} from '../src/shared/watchlistOps';
import type { Watchlist, TickerItem } from '../src/shared/types';

const t = (symbol: string, extra: Partial<TickerItem> = {}): TickerItem => ({ symbol, displaySymbol: symbol, type: 'stock', ...extra });
const lists = (): Watchlist[] => [
  { id: 'a', name: 'Tech', tickers: [t('AAPL'), t('NVDA', { decimals: 3 }), t('MSFT')] },
  { id: 'b', name: 'EU', tickers: [t('ASML.AS')] },
  { id: 'c', name: 'Crypto', tickers: [] },
];

describe('watchlist names', () => {
  it('trims, collapses spaces, caps length, falls back when empty', () => {
    expect(cleanWatchlistName('  Big   Tech ')).toBe('Big Tech');
    expect(cleanWatchlistName('   ', 'Old')).toBe('Old');
    expect(cleanWatchlistName('x'.repeat(100))).toHaveLength(MAX_WATCHLIST_NAME);
  });
  it('next default name skips names in use', () => {
    const l = lists();
    expect(nextWatchlistName(l)).toBe('List 4');
    l.push({ id: 'd', name: 'list 5', tickers: [] });
    expect(nextWatchlistName(l)).toBe('List 6');
  });
  it('rename keeps the old name for blank input', () => {
    expect(renameWatchlist(lists(), 'b', ' Europe ')[1].name).toBe('Europe');
    expect(renameWatchlist(lists(), 'b', '  ')[1].name).toBe('EU');
  });
});

describe('deleteWatchlist', () => {
  it('deleting the active list activates its left neighbour', () => {
    const r = deleteWatchlist(lists(), 'b', 'b');
    expect(r.watchlists.map((w) => w.id)).toEqual(['a', 'c']);
    expect(r.activeWatchlistId).toBe('a');
  });
  it('deleting the first active list activates the next one', () => {
    expect(deleteWatchlist(lists(), 'a', 'a').activeWatchlistId).toBe('b');
  });
  it('deleting another list keeps the active one', () => {
    expect(deleteWatchlist(lists(), 'a', 'c').activeWatchlistId).toBe('a');
  });
  it('the last list cannot be deleted', () => {
    const one = [lists()[0]];
    expect(deleteWatchlist(one, 'a', 'a').watchlists).toBe(one);
  });
});

describe('ordering', () => {
  it('shifts lists left/right within bounds', () => {
    expect(shiftWatchlist(lists(), 'b', -1).map((w) => w.id)).toEqual(['b', 'a', 'c']);
    expect(shiftWatchlist(lists(), 'c', 1).map((w) => w.id)).toEqual(['a', 'b', 'c']);
  });
  it('reorders tickers inside one list only', () => {
    const r = reorderTicker(lists(), 'a', 0, 2);
    expect(r[0].tickers.map((x) => x.symbol)).toEqual(['NVDA', 'MSFT', 'AAPL']);
    expect(r[1].tickers.map((x) => x.symbol)).toEqual(['ASML.AS']);
    expect(reorderTicker(lists(), 'a', 2, 0)[0].tickers.map((x) => x.symbol)).toEqual(['MSFT', 'AAPL', 'NVDA']);
  });
  it('cycles with wrap-around', () => {
    expect(adjacentWatchlistId(lists(), 'c', 1)).toBe('a');
    expect(adjacentWatchlistId(lists(), 'a', -1)).toBe('c');
  });
});

describe('transferTicker', () => {
  it('move removes from source and keeps settings like decimals', () => {
    const r = transferTicker(lists(), 'a', 'c', 'NVDA', 'move');
    expect(r[0].tickers.map((x) => x.symbol)).toEqual(['AAPL', 'MSFT']);
    expect(r[2].tickers).toEqual([t('NVDA', { decimals: 3 })]);
  });
  it('copy keeps the source', () => {
    const r = transferTicker(lists(), 'a', 'b', 'AAPL', 'copy');
    expect(r[0].tickers).toHaveLength(3);
    expect(r[1].tickers.map((x) => x.symbol)).toEqual(['ASML.AS', 'AAPL']);
  });
  it('never duplicates; move into a list that has it just removes from source', () => {
    const l = transferTicker(lists(), 'a', 'b', 'AAPL', 'copy');
    const r = transferTicker(l, 'a', 'b', 'AAPL', 'move');
    expect(r[1].tickers.filter((x) => x.symbol === 'AAPL')).toHaveLength(1);
    expect(r[0].tickers.some((x) => x.symbol === 'AAPL')).toBe(false);
  });
  it('unknown symbol or list is a no-op', () => {
    const l = lists();
    expect(transferTicker(l, 'a', 'zz', 'AAPL', 'move')).toBe(l);
    expect(transferTicker(l, 'a', 'b', 'TSLA', 'move')).toBe(l);
  });
});

import { ALL_LISTS_ID, listsForView, symbolsForView, validActiveId } from '../src/shared/watchlistOps';

describe('All tab (v1.5.0)', () => {
  it('shows every list in the All view, one list otherwise', () => {
    expect(listsForView(lists(), ALL_LISTS_ID).map((w) => w.id)).toEqual(['a', 'b', 'c']);
    expect(listsForView(lists(), 'b').map((w) => w.id)).toEqual(['b']);
    expect(listsForView(lists(), 'nope')).toEqual([]);
  });
  it('fetches each symbol once, even when it is in several lists', () => {
    const l = transferTicker(lists(), 'a', 'b', 'AAPL', 'copy');
    expect(symbolsForView(l, ALL_LISTS_ID)).toEqual(['AAPL', 'NVDA', 'MSFT', 'ASML.AS']);
  });
  it('keeps All active after deleting a list', () => {
    expect(deleteWatchlist(lists(), ALL_LISTS_ID, 'b').activeWatchlistId).toBe(ALL_LISTS_ID);
  });
  it('validates the stored active id', () => {
    expect(validActiveId(lists(), ALL_LISTS_ID, true)).toBe(ALL_LISTS_ID);
    expect(validActiveId(lists(), ALL_LISTS_ID, false)).toBe('a'); // tab switched off
    expect(validActiveId(lists(), 'gone', true)).toBe('a');
    expect(validActiveId(lists(), 'c', true)).toBe('c');
  });
  it('Ctrl+Tab cycles through All first when it is enabled', () => {
    expect(adjacentWatchlistId(lists(), ALL_LISTS_ID, 1, true)).toBe('a');
    expect(adjacentWatchlistId(lists(), 'a', -1, true)).toBe(ALL_LISTS_ID);
    expect(adjacentWatchlistId(lists(), 'a', -1, false)).toBe('c');
  });
});
