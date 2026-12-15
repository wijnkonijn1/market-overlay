/** IPC channel names shared between main and renderer */

export const IPC = {
  WINDOW_MINIMIZE: 'window:minimize',
  WINDOW_MAXIMIZE: 'window:maximize',
  WINDOW_CLOSE: 'window:close',
  WINDOW_IS_MAXIMIZED: 'window:isMaximized',
  WINDOW_SET_ALWAYS_ON_TOP: 'window:setAlwaysOnTop',
  WINDOW_GET_ALWAYS_ON_TOP: 'window:getAlwaysOnTop',
  WINDOW_SET_OPACITY: 'window:setOpacity',
  WINDOW_GET_BOUNDS: 'window:getBounds',
  WINDOW_SET_BOUNDS: 'window:setBounds',

  APP_QUIT: 'app:quit',
  APP_HIDE: 'app:hide',
  APP_SHOW: 'app:show',
  APP_SET_LOGIN_ITEM: 'app:setLoginItem',
  APP_GET_LOGIN_ITEM: 'app:getLoginItem',
  APP_NOTIFY: 'app:notify',
  APP_GET_VERSION: 'app:getVersion',
  APP_OPEN_LOG_FOLDER: 'app:openLogFolder',
  DOCK_UI_LOG: 'dock:uiLog',
  TICKER_CONTEXT_MENU: 'ticker:contextMenu',
  WATCHLIST_CONTEXT_MENU: 'watchlist:contextMenu',

  STORE_GET: 'store:get',
  STORE_SET: 'store:set',
  STORE_GET_ALL: 'store:getAll',
  STORE_SET_ALL: 'store:setAll',

  MARKET_SEARCH: 'market:search',
  MARKET_QUOTE: 'market:quote',
  MARKET_QUOTES: 'market:quotes',
  MARKET_HISTORY: 'market:history',
  MARKET_STATUS: 'market:status',
  MARKET_NEXT_OPEN: 'market:nextOpen',
  MARKET_TEST_PROVIDER: 'market:testProvider',
  MARKET_PROVIDER_STATUS: 'market:providerStatus',
  UPDATE_CHECK: 'update:check',
  UPDATE_INSTALL: 'update:install',
  EVENT_UPDATE_STATUS: 'event:updateStatus',

  WATCHLIST_EXPORT: 'watchlist:export',
  WATCHLIST_IMPORT: 'watchlist:import',

  DOCK_SET: 'dock:set',
  DOCK_GET: 'dock:get',
  DOCK_RESERVE: 'dock:reserve',
  DOCK_SET_THICKNESS: 'dock:setThickness',
  DOCK_DRAG_START: 'dock:dragStart',
  DOCK_DRAG_END: 'dock:dragEnd',

  EVENT_SHORTCUT: 'event:shortcut',
  EVENT_TRAY_ACTION: 'event:trayAction',
  EVENT_WATCHLIST_SWITCH: 'event:watchlistSwitch',
  EVENT_QUOTE_UPDATE: 'event:quoteUpdate',
  EVENT_STATE_RELOAD: 'event:stateReload',
  EVENT_DOCK_CHANGED: 'event:dockChanged',
  EVENT_CRYPTO_STREAM_STATUS: 'event:cryptoStreamStatus',
} as const;

export type IpcChannel = (typeof IPC)[keyof typeof IPC];

export type ShortcutAction =
  | 'add-ticker'
  | 'close-hide'
  | 'refresh'
  | 'settings'
  | 'escape';

export type TrayAction =
  | 'show'
  | 'hide'
  | 'refresh'
  | 'settings'
  | 'quit'
  | 'alerts'
  | { type: 'watchlist'; id: string };

export type WatchlistExportFormat = 'json' | 'csv';
export type WatchlistImportMode = 'merge' | 'replace';

export interface QuotePartialUpdate {
  symbol: string;
  price: number;
  change?: number;
  changePercent?: number;
  high24h?: number;
  low24h?: number;
  volume24h?: number;
  timestamp: number;
  source: 'binance-ws';
}

export interface CryptoStreamStatus {
  connected: boolean;
  streaming: boolean;
  symbols: string[];
  lastError?: string;
}

export interface DockState {
  position: import('./types').DockPosition;
  reserveWorkArea: boolean;
  thickness: number;
  workAreaReserved: boolean;
  platformSupport: 'strut' | 'appbar' | 'snap-only' | 'none';
}

export interface TickerContextMenuRequest {
  symbol: string;
  displaySymbol: string;
  /** Current per-ticker decimals; undefined/null = automatic. */
  decimals?: number | null;
  /** Label for the automatic value, e.g. "4" or "2–6". */
  autoLabel: string;
  /** Other watchlists, for the "Move to" / "Copy to" submenus. */
  otherLists?: Array<{ id: string; name: string; has: boolean }>;
}

export type TickerContextMenuResult =
  | { action: 'decimals'; decimals: number | null }
  | { action: 'remove' }
  | { action: 'details' }
  | { action: 'move' | 'copy'; targetId: string }
  | { action: 'move-new' }
  | { action: 'alert' }
  | null;

export interface WatchlistContextMenuRequest {
  id: string;
  name: string;
  tickerCount: number;
  canMoveLeft: boolean;
  canMoveRight: boolean;
  canDelete: boolean;
  sort?: import('./types').WatchlistSort;
}

/** 'delete' is only returned after the user confirmed it. */
export type WatchlistContextMenuResult =
  | { action: 'rename' | 'left' | 'right' | 'delete' | 'new' }
  | { action: 'sort'; sort: import('./types').WatchlistSort }
  | null;

export interface ProviderStatus {
  mode: import('./types').DataProvider;
  lastError: string | null;
}

export interface ProviderTestResult {
  ok: boolean;
  provider: import('./types').DataProvider;
  message: string;
  price?: number;
  source?: string;
}

export type UpdateStatus =
  | { state: 'idle' | 'checking' | 'none' | 'unsupported'; message?: string }
  | { state: 'available' | 'downloading'; version: string; percent?: number }
  | { state: 'ready'; version: string }
  | { state: 'error'; message: string };
