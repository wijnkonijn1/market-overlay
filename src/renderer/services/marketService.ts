import type { Quote, SparklineData, Timeframe } from '../../shared/types';
import { useAppStore } from '../store/appStore';
import { fxSymbolsNeeded } from '../../shared/fx';
import { evaluateAlerts, describeAlert } from '../../shared/alerts';
import { nextRefreshDelay } from '../../shared/refreshPlan';
import { formatPriceWith, resolveDecimals } from '../../shared/priceFormat';
import { symbolsForView } from '../../shared/watchlistOps';

let refreshTimer: ReturnType<typeof setTimeout> | null = null;
let inFlight = false;

function api() {
  return window.marketOverlay;
}

/** Symbols of the visible list (every list in the All tab) plus every symbol with an active alert. */
function watchedSymbols(): string[] {
  const st = useAppStore.getState();
  const list = symbolsForView(st.watchlists, st.activeWatchlistId);
  const alerts = st.alerts.filter((a) => a.enabled).map((a) => a.symbol);
  return [...new Set([...list, ...alerts])];
}

function fxNeeded(symbols: string[]): string[] {
  const st = useAppStore.getState();
  return fxSymbolsNeeded(
    symbols.map((s) => st.quotes[s]?.currency),
    st.settings.displayCurrency
  );
}

export async function refreshQuotes(force = false): Promise<void> {
  const store = useAppStore.getState();
  const symbols = watchedSymbols();
  if (!symbols.length) {
    store.setRefreshing(false);
    scheduleRefresh();
    return;
  }
  if (inFlight && !force) return;
  inFlight = true;
  store.setRefreshing(true);
  try {
    // Exchange rates for the display currency ride along (known currencies);
    // rates for currencies seen for the first time are fetched right after.
    const fx = fxNeeded(symbols);
    const quotes = (await api().quotes([...symbols, ...fx])) as Quote[];
    store.setQuotes(quotes, { unavailable: quotes.length === 0 });
    const missingFx = fxNeeded(symbols).filter((s) => !useAppStore.getState().quotes[s]);
    if (missingFx.length) {
      const extra = (await api().quotes(missingFx)) as Quote[];
      if (extra.length) store.setQuotes(extra);
    }
    checkAlerts();
    void api().providerStatus?.().then((s) => useAppStore.getState().setProviderStatus(s)).catch(() => {});
    void refreshSparklines();
  } catch (err) {
    console.warn('refresh failed', err);
    store.setQuotes([], { unavailable: true });
  } finally {
    inFlight = false;
    scheduleRefresh();
  }
}

/** Evaluate alerts against the current quotes and show notifications. */
export function checkAlerts(): void {
  const st = useAppStore.getState();
  if (!st.alerts.length) return;
  const res = evaluateAlerts(st.alerts, st.quotes);
  if (!res.changed) return;
  st.setAlerts(res.alerts);
  for (const { alert, quote } of res.fired) {
    const ticker = st.watchlists.flatMap((w) => w.tickers).find((t) => t.symbol === alert.symbol);
    const price = formatPriceWith(
      quote.price,
      quote.currency,
      resolveDecimals(alert.symbol, quote.type, quote.price, ticker?.decimals)
    );
    const pct = `${quote.changePercent >= 0 ? '+' : ''}${quote.changePercent.toFixed(2)}%`;
    void api()?.notify?.(
      `Alert: ${describeAlert(alert, ticker?.displaySymbol)}`,
      `${ticker?.displaySymbol ?? alert.symbol} is at ${price} (${pct} today)${alert.repeat ? '' : '. Alert switched off.'}`
    );
  }
}

let lastStreamCheck = 0;
/** Crypto stream ticks arrive several times a second: check alerts at most every 2 s. */
export function checkAlertsThrottled(): void {
  const now = Date.now();
  if (now - lastStreamCheck < 2000) return;
  lastStreamCheck = now;
  checkAlerts();
}

const HISTORY_TTL: Record<Timeframe, number> = {
  '1D': 5 * 60_000,
  '5D': 15 * 60_000,
  '1M': 60 * 60_000,
  '3M': 6 * 3600_000,
  '6M': 6 * 3600_000,
  '1Y': 12 * 3600_000,
  '5Y': 24 * 3600_000,
};
const historyFetchedAt = new Map<string, number>();
let sparkInFlight = false;

/** Mini-chart data for the visible list, refreshed at most once per TTL. */
export async function refreshSparklines(force = false): Promise<void> {
  const st = useAppStore.getState();
  if (!st.settings.showCharts || sparkInFlight) return;
  const tf = st.settings.chartTimeframe;
  const now = Date.now();
  const due = symbolsForView(st.watchlists, st.activeWatchlistId)
    .filter((s) => force || now - (historyFetchedAt.get(`${s}:${tf}`) ?? 0) > HISTORY_TTL[tf])
    .slice(0, 60);
  if (!due.length) return;
  sparkInFlight = true;
  try {
    for (let i = 0; i < due.length; i += 4) {
      await Promise.all(
        due.slice(i, i + 4).map(async (sym) => {
          historyFetchedAt.set(`${sym}:${tf}`, Date.now());
          try {
            const hist = (await api().history(sym, tf)) as SparklineData | null;
            if (hist) useAppStore.getState().setSparkline(hist);
          } catch {
            /* keep the old chart */
          }
        })
      );
    }
  } finally {
    sparkInFlight = false;
  }
}

/**
 * Plan the next automatic refresh. Smart refresh: every 5 min while all
 * watched markets are closed, back to normal at the next session start.
 */
export function scheduleRefresh(): void {
  if (refreshTimer) {
    clearTimeout(refreshTimer);
    refreshTimer = null;
  }
  const st = useAppStore.getState();
  const interval = st.settings.refreshInterval;
  if (interval <= 0) {
    if (st.slowRefresh) st.setSlowRefresh(false);
    return;
  }
  const { delayMs, slow } = nextRefreshDelay(
    watchedSymbols().map((s) => st.quotes[s]),
    interval,
    st.settings.smartRefresh
  );
  if (slow !== st.slowRefresh) st.setSlowRefresh(slow);
  refreshTimer = setTimeout(() => void refreshQuotes(), delayMs);
}
