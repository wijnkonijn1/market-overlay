import { create } from 'zustand';
import { sanitizeDecimals } from '../../shared/priceFormat';
import type {
  PersistedState,
  AppSettings,
  Watchlist,
  TickerItem,
  Alert,
  Quote,
  SparklineData,
  SearchResult,
} from '../../shared/types';
import { createDefaultState, DEFAULT_SETTINGS } from '../../shared/types';
import { displaySymbol, normalizeSymbol } from '../../shared/cryptoMap';
import {
  cleanWatchlistName,
  nextWatchlistName,
  renameWatchlist as renameWl,
  deleteWatchlist as deleteWl,
  shiftWatchlist,
  reorderTicker as reorderTickerOp,
  transferTicker,
  validActiveId,
  isAllView,
} from '../../shared/watchlistOps';
import type { QuotePartialUpdate, CryptoStreamStatus, ProviderStatus, UpdateStatus } from '../../shared/ipc';
import type { WatchlistSort, AlertCondition } from '../../shared/types';
import { newAlert } from '../../shared/alerts';

export type PanelView = 'none' | 'add' | 'settings' | 'alerts' | 'detail';

interface AppStore {
  hydrated: boolean;
  watchlists: Watchlist[];
  activeWatchlistId: string;
  settings: AppSettings;
  alerts: Alert[];
  quotes: Record<string, Quote>;
  sparklines: Record<string, SparklineData>;
  lastUpdated: number | null;
  refreshing: boolean;
  dataUnavailable: boolean;
  selectedSymbol: string | null;
  /** List the selected ticker belongs to (matters in the All tab). */
  selectedListId: string | null;
  /** True while the All tab is shown. */
  isAllView: () => boolean;
  /** List that row actions apply to: the given one, else the active list. */
  listIdFor: (listId?: string | null) => string;
  toggleGroupCollapsed: (listId: string) => void;
  panel: PanelView;
  searchQuery: string;
  searchResults: SearchResult[];
  searching: boolean;
  cryptoStream: CryptoStreamStatus;
  hydrate: (state: PersistedState) => void;
  persist: () => Promise<void>;
  toPersisted: () => PersistedState;
  activeWatchlist: () => Watchlist | undefined;
  /** Create a list (empty name → "List N") and make it active. */
  createWatchlist: (name?: string, opts?: { activate?: boolean }) => string;
  /** Tab currently shown as a rename input (UI state, not persisted). */
  renamingWatchlistId: string | null;
  setRenamingWatchlist: (id: string | null) => void;
  renameWatchlist: (id: string, name: string) => void;
  /** No-op on the last remaining list. */
  deleteWatchlist: (id: string) => void;
  moveWatchlist: (id: string, dir: -1 | 1) => void;
  setActiveWatchlist: (id: string) => void;
  /** Reorder a ticker inside the active list. */
  reorderTicker: (from: number, to: number, listId?: string) => void;
  /** Copy or move a ticker from the active list to another list. */
  transferTicker: (symbol: string, toId: string, mode: 'copy' | 'move', fromId?: string) => void;
  /** Adds to `listId`, or to the active list when omitted. */
  addTicker: (ticker: TickerItem, listId?: string) => void;
  removeTicker: (symbol: string, listId?: string) => void;
  /** Per-ticker price decimals (0–8) in the active watchlist; undefined = automatic. */
  setTickerDecimals: (symbol: string, decimals: number | undefined, listId?: string) => void;
  updateSettings: (partial: Partial<AppSettings>) => void;
  setQuotes: (quotes: Quote[], opts?: { unavailable?: boolean }) => void;
  applyQuotePartial: (update: QuotePartialUpdate) => void;
  setSparkline: (data: SparklineData) => void;
  setRefreshing: (v: boolean) => void;
  setPanel: (panel: PanelView) => void;
  setSelectedSymbol: (symbol: string | null, listId?: string | null) => void;
  setSearchQuery: (q: string) => void;
  setSearchResults: (r: SearchResult[]) => void;
  setSearching: (v: boolean) => void;
  setCryptoStream: (s: CryptoStreamStatus) => void;
  /** Quote source + last problem, from main after each refresh. */
  providerStatus: ProviderStatus | null;
  setProviderStatus: (s: ProviderStatus | null) => void;
  /** True while smart refresh polls slowly (all markets closed). */
  slowRefresh: boolean;
  setSlowRefresh: (v: boolean) => void;
  updateStatus: UpdateStatus | null;
  setUpdateStatus: (s: UpdateStatus | null) => void;
  /** Symbol to preselect when the alerts panel opens. */
  alertDraftSymbol: string | null;
  openAlerts: (symbol?: string | null) => void;
  addAlert: (fields: { symbol: string; condition: AlertCondition; threshold: number; repeat?: boolean }) => void;
  updateAlert: (id: string, partial: Partial<Alert>) => void;
  removeAlert: (id: string) => void;
  setAlerts: (alerts: Alert[]) => void;
  /** Position of a ticker in the active list; undefined clears the field. */
  setTickerPosition: (symbol: string, quantity: number | undefined, costPrice: number | undefined, listId?: string) => void;
  setWatchlistSort: (id: string, sort: WatchlistSort) => void;
}

function uid(prefix = 'id'): string {
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
}

let persistTimer: ReturnType<typeof setTimeout> | null = null;

async function doPersist(getState: () => AppStore) {
  const api = typeof window !== 'undefined' ? window.marketOverlay : null;
  if (!api?.setState) return;
  const s = getState();
  if (!s.hydrated) return;
  await api.setState(s.toPersisted());
}

export const useAppStore = create<AppStore>((set, get) => ({
  hydrated: false,
  watchlists: createDefaultState().watchlists,
  activeWatchlistId: 'main',
  settings: { ...DEFAULT_SETTINGS },
  alerts: [],
  quotes: {},
  sparklines: {},
  lastUpdated: null,
  refreshing: false,
  dataUnavailable: false,
  selectedSymbol: null,
  selectedListId: null,
  isAllView: () => isAllView(get().activeWatchlistId),
  listIdFor: (listId) => listId ?? get().activeWatchlistId,
  toggleGroupCollapsed: (listId) => {
    const cur = get().settings.collapsedGroups ?? [];
    get().updateSettings({
      collapsedGroups: cur.includes(listId) ? cur.filter((x) => x !== listId) : [...cur, listId],
    });
  },
  panel: 'none',
  searchQuery: '',
  searchResults: [],
  searching: false,
  cryptoStream: { connected: false, streaming: false, symbols: [] },
  renamingWatchlistId: null,
  setRenamingWatchlist: (id) => set({ renamingWatchlistId: id }),
  providerStatus: null,
  setProviderStatus: (providerStatus) => set({ providerStatus }),
  slowRefresh: false,
  setSlowRefresh: (slowRefresh) => set({ slowRefresh }),
  updateStatus: null,
  setUpdateStatus: (updateStatus) => set({ updateStatus }),
  alertDraftSymbol: null,
  openAlerts: (symbol) => set({ panel: 'alerts', alertDraftSymbol: symbol ?? null }),

  addAlert: (fields) => {
    const a = newAlert(fields, get().quotes[fields.symbol], uid('al'));
    set((s) => ({ alerts: [...s.alerts, a] }));
    void get().persist();
  },
  updateAlert: (id, partial) => {
    set((s) => ({ alerts: s.alerts.map((a) => (a.id === id ? { ...a, ...partial } : a)) }));
    void get().persist();
  },
  removeAlert: (id) => {
    set((s) => ({ alerts: s.alerts.filter((a) => a.id !== id) }));
    void get().persist();
  },
  setAlerts: (alerts) => {
    set({ alerts });
    void get().persist();
  },

  setTickerPosition: (symbol, quantity, costPrice, listId) => {
    const target = get().listIdFor(listId);
    const clean = (v: number | undefined) => (v != null && Number.isFinite(v) && v !== 0 ? v : undefined);
    const q = clean(quantity);
    const c = q === undefined ? undefined : clean(costPrice);
    set((s) => ({
      watchlists: s.watchlists.map((w) =>
        w.id !== target
          ? w
          : {
              ...w,
              tickers: w.tickers.map((t) => {
                if (t.symbol !== symbol) return t;
                const { quantity: _q, costPrice: _c, ...rest } = t;
                return { ...rest, ...(q !== undefined ? { quantity: q } : {}), ...(c !== undefined ? { costPrice: c } : {}) };
              }),
            }
      ),
    }));
    void get().persist();
  },

  setWatchlistSort: (id, sort) => {
    set((s) => ({ watchlists: s.watchlists.map((w) => (w.id === id ? { ...w, sort } : w)) }));
    void get().persist();
  },

  hydrate: (state) => {
    const watchlists = state.watchlists?.length ? state.watchlists : createDefaultState().watchlists;
    set({
      hydrated: true,
      watchlists,
      // A stale id (list deleted elsewhere / bad import) falls back to the first list.
      activeWatchlistId: validActiveId(
        watchlists,
        state.activeWatchlistId,
        { ...DEFAULT_SETTINGS, ...(state.settings || {}) }.showAllTab
      ),
      settings: { ...DEFAULT_SETTINGS, ...(state.settings || {}) },
      alerts: state.alerts || [],
      quotes: state.quoteCache || {},
    });
  },

  persist: async () => {
    if (persistTimer) clearTimeout(persistTimer);
    persistTimer = setTimeout(() => void doPersist(get), 200);
  },

  toPersisted: () => {
    const s = get();
    return {
      version: 1,
      watchlists: s.watchlists,
      activeWatchlistId: s.activeWatchlistId,
      settings: s.settings,
      alerts: s.alerts,
      window: createDefaultState().window,
      quoteCache: s.quotes,
    };
  },

  activeWatchlist: () => get().watchlists.find((w) => w.id === get().activeWatchlistId),

  createWatchlist: (name, opts) => {
    const id = uid('wl');
    set((s) => ({
      watchlists: [
        ...s.watchlists,
        { id, name: cleanWatchlistName(name ?? '', nextWatchlistName(s.watchlists)), tickers: [] },
      ],
      activeWatchlistId: opts?.activate === false ? s.activeWatchlistId : id,
    }));
    void get().persist();
    return id;
  },

  renameWatchlist: (id, name) => {
    set((s) => ({ watchlists: renameWl(s.watchlists, id, name) }));
    void get().persist();
  },

  deleteWatchlist: (id) => {
    set((s) => deleteWl(s.watchlists, s.activeWatchlistId, id));
    void get().persist();
  },

  moveWatchlist: (id, dir) => {
    set((s) => ({ watchlists: shiftWatchlist(s.watchlists, id, dir) }));
    void get().persist();
  },

  reorderTicker: (from, to, listId) => {
    const target = get().listIdFor(listId);
    set((s) => ({ watchlists: reorderTickerOp(s.watchlists, target, from, to) }));
    void get().persist();
  },

  transferTicker: (symbol, toId, mode, fromId) => {
    const from = get().listIdFor(fromId);
    set((s) => ({
      watchlists: transferTicker(s.watchlists, from, toId, symbol, mode),
      selectedSymbol:
        mode === 'move' && s.selectedSymbol === symbol && (s.selectedListId ?? s.activeWatchlistId) === from
          ? null
          : s.selectedSymbol,
    }));
    void get().persist();
  },

  setActiveWatchlist: (id) => {
    set({ activeWatchlistId: id });
    void get().persist();
  },

  addTicker: (ticker, listId) => {
    const symbol = normalizeSymbol(ticker.symbol);
    const item: TickerItem = {
      ...ticker,
      symbol,
      displaySymbol: ticker.displaySymbol || displaySymbol(symbol),
    };
    set((s) => ({
      watchlists: s.watchlists.map((w) => {
        // In the All tab there is no single active list: add to the first one.
        const target = listId ?? (isAllView(s.activeWatchlistId) ? s.watchlists[0]?.id : s.activeWatchlistId);
        if (w.id !== target) return w;
        if (w.tickers.some((t) => t.symbol === item.symbol)) return w;
        return { ...w, tickers: [...w.tickers, item] };
      }),
    }));
    void get().persist();
  },

  setTickerDecimals: (symbol, decimals, listId) => {
    const target = get().listIdFor(listId);
    const d = sanitizeDecimals(decimals);
    set((s) => ({
      watchlists: s.watchlists.map((w) => {
        if (w.id !== target) return w;
        return {
          ...w,
          tickers: w.tickers.map((t) => {
            if (t.symbol !== symbol) return t;
            const { decimals: _old, ...rest } = t;
            return d === undefined ? rest : { ...rest, decimals: d };
          }),
        };
      }),
    }));
    void get().persist();
  },

  removeTicker: (symbol, listId) => {
    const target = get().listIdFor(listId);
    set((s) => ({
      watchlists: s.watchlists.map((w) =>
        w.id === target
          ? { ...w, tickers: w.tickers.filter((t) => t.symbol !== symbol) }
          : w
      ),
      selectedSymbol: s.selectedSymbol === symbol ? null : s.selectedSymbol,
    }));
    void get().persist();
  },

  updateSettings: (partial) => {
    set((s) => ({ settings: { ...s.settings, ...partial } }));
    void get().persist();
    const api = window.marketOverlay;
    const next = get().settings;
    if (partial.alwaysOnTop != null) void api?.setAlwaysOnTop(next.alwaysOnTop);
    if (partial.transparency != null) void api?.setOpacity(next.transparency);
    if (partial.startWithOS != null) void api?.setLoginItem(next.startWithOS);
    if (partial.dockPosition != null) void api?.setDock(next.dockPosition);
    if (partial.reserveWorkArea != null) void api?.setDockReserve(next.reserveWorkArea);
    if (partial.dockThickness != null) {
      void api?.setDockThickness?.(next.dockThickness, 'settings').then((applied) => {
        if (typeof applied === 'number' && get().settings.dockThickness === next.dockThickness && applied !== next.dockThickness) {
          set((s) => ({ settings: { ...s.settings, dockThickness: applied } }));
        }
      });
    }
  },

  setQuotes: (quotes, opts) => {
    set((s) => {
      const next = { ...s.quotes };
      for (const q of quotes) next[q.symbol] = q;
      return {
        quotes: next,
        lastUpdated: quotes.length ? Date.now() : s.lastUpdated,
        dataUnavailable: Boolean(opts?.unavailable),
        refreshing: false,
      };
    });
    void get().persist();
  },

  applyQuotePartial: (update) => {
    set((s) => {
      const prev = s.quotes[update.symbol];
      if (!prev) {
        return {
          quotes: {
            ...s.quotes,
            [update.symbol]: {
              symbol: update.symbol,
              price: update.price,
              change: update.change ?? 0,
              changePercent: update.changePercent ?? 0,
              currency: 'USD',
              marketState: 'CRYPTO_24_7',
              delayed: false,
              timestamp: update.timestamp,
              type: 'crypto',
              high24h: update.high24h,
              low24h: update.low24h,
              volume24h: update.volume24h,
            },
          },
          lastUpdated: Date.now(),
        };
      }
      return {
        quotes: {
          ...s.quotes,
          [update.symbol]: {
            ...prev,
            price: update.price,
            change: update.change ?? prev.change,
            changePercent: update.changePercent ?? prev.changePercent,
            high24h: update.high24h ?? prev.high24h,
            low24h: update.low24h ?? prev.low24h,
            volume24h: update.volume24h ?? prev.volume24h,
            timestamp: update.timestamp,
            delayed: false,
          },
        },
        lastUpdated: Date.now(),
      };
    });
  },

  setSparkline: (data) => {
    set((s) => ({
      sparklines: { ...s.sparklines, [`${data.symbol}:${data.timeframe}`]: data },
    }));
  },
  setRefreshing: (v) => set({ refreshing: v }),
  setPanel: (panel) => set({ panel }),
  setSelectedSymbol: (symbol, listId) =>
    set({
      selectedSymbol: symbol,
      selectedListId: symbol ? listId ?? null : null,
      panel: symbol ? 'detail' : get().panel === 'detail' ? 'none' : get().panel,
    }),
  setSearchQuery: (q) => set({ searchQuery: q }),
  setSearchResults: (r) => set({ searchResults: r }),
  setSearching: (v) => set({ searching: v }),
  setCryptoStream: (cryptoStream) => set({ cryptoStream }),
}));
