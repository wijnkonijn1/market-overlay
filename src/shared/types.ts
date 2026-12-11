/** Shared types used by main and renderer */

export type AssetType = 'stock' | 'etf' | 'index' | 'crypto' | 'currency' | 'other';

export type MarketState = 'REGULAR' | 'PRE' | 'POST' | 'CLOSED' | 'CRYPTO_24_7' | 'UNKNOWN';

export type Timeframe = '1D' | '5D' | '1M' | '3M' | '6M' | '1Y' | '5Y';

export type RefreshInterval = 5 | 10 | 30 | 60 | 300 | 900 | 0; // 0 = manual

export type Theme = 'dark' | 'light' | 'transparent';

export type LayoutMode = 'compact' | 'detailed';

export type DisplayCurrency = 'native' | 'USD' | 'EUR' | 'GBP';

export type DockPosition = 'floating' | 'left' | 'right' | 'top' | 'bottom';

/** Where quotes come from. 'auto' = yahoo-finance2 with Yahoo HTTP fallback. */
export type DataProvider = 'auto' | 'yahoo-finance2' | 'yahoo-http' | 'finnhub';

export type WatchlistSort = 'manual' | 'change-desc' | 'change-asc' | 'symbol' | 'value-desc';

export interface SearchResult {
  symbol: string;
  name: string;
  type: AssetType;
  exchange?: string;
  currency?: string;
}

export interface Quote {
  symbol: string;
  name?: string;
  price: number;
  change: number;
  changePercent: number;
  currency: string;
  previousClose?: number;
  dayHigh?: number;
  dayLow?: number;
  volume?: number;
  marketCap?: number;
  fiftyTwoWeekHigh?: number;
  fiftyTwoWeekLow?: number;
  volume24h?: number;
  high24h?: number;
  low24h?: number;
  marketState: MarketState;
  delayed: boolean;
  delayMinutes?: number;
  timestamp: number;
  type: AssetType;
  exchange?: string;
  nextOpenLabel?: string;
  nextOpenAt?: number;
  /**
   * Latest extended-hours trade (US pre-market / after-hours), when fresher than
   * the last regular trade. For PRE, `price`/`change` above already show the
   * pre-market move; for POST they keep the regular close and this is extra.
   */
  extended?: ExtendedQuote;
  /** Which backend delivered this quote (yahoo-finance2, yahoo-http, finnhub, coingecko, binance-ws). */
  source?: string;
  /** Next moment any session (incl. pre-market) starts, when currently closed. */
  nextActiveAt?: number;
}

export interface ExtendedQuote {
  session: 'PRE' | 'POST';
  price: number;
  /** Change vs. `basePrice` (the last regular-session close). */
  change: number;
  changePercent: number;
  time?: number;
  basePrice: number;
}

export interface HistoricalPoint {
  date: number;
  close: number;
}

export interface SparklineData {
  symbol: string;
  timeframe: Timeframe;
  points: HistoricalPoint[];
}

export interface TickerItem {
  symbol: string;
  displaySymbol: string;
  name?: string;
  type: AssetType;
  exchange?: string;
  /** Price decimals 0–8; undefined = automatic (forex 4, others 2 / up to 6 below 1). */
  decimals?: number;
  /** Position: number of shares/units held (may be fractional). */
  quantity?: number;
  /** Position: average purchase price per unit, in the ticker's own currency. */
  costPrice?: number;
}

export interface Watchlist {
  id: string;
  name: string;
  tickers: TickerItem[];
  /** Row order; 'manual' (default) = drag order. */
  sort?: WatchlistSort;
}

export type AlertCondition = 'price_above' | 'price_below' | 'pct_above' | 'pct_below';

export interface Alert {
  id: string;
  symbol: string;
  condition: AlertCondition;
  threshold: number;
  enabled: boolean;
  triggered: boolean;
  lastFiredAt?: number;
  /** false/undefined = fire once then disable; true = re-arm when the condition clears. */
  repeat?: boolean;
  createdAt?: number;
}

export interface WindowState {
  x?: number;
  y?: number;
  width: number;
  height: number;
  isMaximized?: boolean;
}

export interface AppSettings {
  transparency: number;
  alwaysOnTop: boolean;
  refreshInterval: RefreshInterval;
  showCharts: boolean;
  showPercent: boolean;
  showAbsolute: boolean;
  layout: LayoutMode;
  fontSize: number;
  theme: Theme;
  displayCurrency: DisplayCurrency;
  defaultWatchlistId: string;
  minimizeToTray: boolean;
  startWithOS: boolean;
  chartTimeframe: Timeframe;
  /** Prefer Binance public WebSocket for crypto mid prices */
  cryptoStreaming: boolean;
  /** Dock position; floating = undocked */
  dockPosition: DockPosition;
  /** Shrink usable work area when docked (taskbar-like). Platform-dependent. */
  reserveWorkArea: boolean;
  /** Dock strip thickness in px (width for L/R, height for T/B) */
  dockThickness: number;
  /** True once the user changed thickness (drag or slider). Used for default migration. */
  dockThicknessUserSet?: boolean;
  /** Settings schema marker for one-time migrations (2 = default thickness 210). */
  settingsSchema?: number;
  /** Quote source; search and charts always use Yahoo. */
  dataProvider: DataProvider;
  /** Free key from finnhub.io; only used when dataProvider = 'finnhub'. */
  finnhubApiKey: string;
  /** Refresh every 5 min while every market in the list is closed. */
  smartRefresh: boolean;
  /** Check GitHub releases for updates at start-up (installed version only). */
  autoUpdate: boolean;
  /** Show the "All" tab (every list, grouped per list). */
  showAllTab: boolean;
  /** List ids collapsed in the All tab. */
  collapsedGroups: string[];
}

export interface PersistedState {
  version: number;
  watchlists: Watchlist[];
  activeWatchlistId: string;
  settings: AppSettings;
  alerts: Alert[];
  window: WindowState;
  quoteCache?: Record<string, Quote>;
}

export const DEFAULT_SETTINGS: AppSettings = {
  transparency: 92,
  alwaysOnTop: true,
  refreshInterval: 30,
  showCharts: true,
  showPercent: true,
  showAbsolute: true,
  layout: 'detailed',
  fontSize: 13,
  theme: 'dark',
  displayCurrency: 'native',
  defaultWatchlistId: 'main',
  minimizeToTray: true,
  startWithOS: false,
  chartTimeframe: '1D',
  cryptoStreaming: true,
  dockPosition: 'floating',
  reserveWorkArea: true,
  dockThickness: 210,
  dockThicknessUserSet: false,
  settingsSchema: 2,
  dataProvider: 'auto',
  finnhubApiKey: '',
  smartRefresh: true,
  autoUpdate: true,
  showAllTab: true,
  collapsedGroups: [],
};

export const DEFAULT_WINDOW: WindowState = {
  width: 420,
  height: 560,
};

export function createDefaultState(): PersistedState {
  return {
    version: 1,
    watchlists: [{ id: 'main', name: 'Main', tickers: [] }],
    activeWatchlistId: 'main',
    settings: { ...DEFAULT_SETTINGS },
    alerts: [],
    window: { ...DEFAULT_WINDOW },
    quoteCache: {},
  };
}
