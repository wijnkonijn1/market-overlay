import React, { useEffect, useMemo, useCallback, useState } from 'react';
import { useAppStore } from './store/appStore';
import { SettingsPanel } from './components/SettingsPanel';
import { AddTickerModal } from './components/AddTickerModal';
import { DockResizeHandle } from './components/DockResizeHandle';
import { WatchlistTabs, TICKER_DRAG_TYPE } from './components/WatchlistTabs';
import { TickerRow, rowDensity, BellIcon } from './components/TickerRow';
import { ListSummary } from './components/ListSummary';
import { AlertsPanel } from './components/AlertsPanel';
import { DetailPanel } from './components/DetailPanel';
import { PROVIDER_SHORT } from './components/DataSourceSettings';
import { adjacentWatchlistId } from '../shared/watchlistOps';
import { sortTickers } from '../shared/positions';
import { autoDecimalsLabel } from './utils/format';
import {
  refreshQuotes,
  scheduleRefresh,
  refreshSparklines,
  checkAlertsThrottled,
} from './services/marketService';
import { dockRowDensity } from '../shared/dockBounds';
import type { TickerItem } from '../shared/types';

export function App() {
  // Version comes from the main process (app.getVersion() = package.json), never hardcoded.
  const [appVersion, setAppVersion] = useState<string>('');
  useEffect(() => {
    void window.marketOverlay?.getVersion?.().then((v) => setAppVersion(String(v || ''))).catch(() => {});
  }, []);
  const hydrated = useAppStore((s) => s.hydrated);
  const hydrate = useAppStore((s) => s.hydrate);
  const activeWatchlistId = useAppStore((s) => s.activeWatchlistId);
  const setActiveWatchlist = useAppStore((s) => s.setActiveWatchlist);
  const settings = useAppStore((s) => s.settings);
  const quotes = useAppStore((s) => s.quotes);
  const sparklines = useAppStore((s) => s.sparklines);
  const alerts = useAppStore((s) => s.alerts);
  const panel = useAppStore((s) => s.panel);
  const setPanel = useAppStore((s) => s.setPanel);
  const selectedSymbol = useAppStore((s) => s.selectedSymbol);
  const setSelectedSymbol = useAppStore((s) => s.setSelectedSymbol);
  const removeTicker = useAppStore((s) => s.removeTicker);
  const refreshing = useAppStore((s) => s.refreshing);
  const lastUpdated = useAppStore((s) => s.lastUpdated);
  const dataUnavailable = useAppStore((s) => s.dataUnavailable);
  const cryptoStream = useAppStore((s) => s.cryptoStream);
  const providerStatus = useAppStore((s) => s.providerStatus);
  const slowRefresh = useAppStore((s) => s.slowRefresh);
  const updateStatus = useAppStore((s) => s.updateStatus);
  const setUpdateStatus = useAppStore((s) => s.setUpdateStatus);
  const applyQuotePartial = useAppStore((s) => s.applyQuotePartial);
  const setCryptoStream = useAppStore((s) => s.setCryptoStream);
  const active = useAppStore((s) => s.activeWatchlist());
  const setTickerDecimals = useAppStore((s) => s.setTickerDecimals);
  const transferTicker = useAppStore((s) => s.transferTicker);
  const reorderTicker = useAppStore((s) => s.reorderTicker);
  const openAlerts = useAppStore((s) => s.openAlerts);
  const alertDraftSymbol = useAppStore((s) => s.alertDraftSymbol);
  const [dragIndex, setDragIndex] = useState<number | null>(null);
  const [dropIndex, setDropIndex] = useState<number | null>(null);

  // Native right-click menu per row.
  const onRowContextMenu = useCallback(
    async (t: TickerItem, price: number) => {
      const api = window.marketOverlay;
      if (!api?.showTickerContextMenu) return;
      const st = useAppStore.getState();
      const res = await api.showTickerContextMenu({
        symbol: t.symbol,
        displaySymbol: t.displaySymbol,
        decimals: t.decimals ?? null,
        autoLabel: autoDecimalsLabel(t.symbol, t.type, price),
        otherLists: st.watchlists
          .filter((w) => w.id !== st.activeWatchlistId)
          .map((w) => ({ id: w.id, name: w.name, has: w.tickers.some((x) => x.symbol === t.symbol) })),
      });
      if (!res) return;
      if (res.action === 'decimals') setTickerDecimals(t.symbol, res.decimals ?? undefined);
      else if (res.action === 'remove') removeTicker(t.symbol);
      else if (res.action === 'move' || res.action === 'copy') transferTicker(t.symbol, res.targetId, res.action);
      else if (res.action === 'move-new') {
        // New list next to the current one; stay here and let the user name it.
        const id = useAppStore.getState().createWatchlist(undefined, { activate: false });
        transferTicker(t.symbol, id, 'move');
        useAppStore.getState().setRenamingWatchlist(id);
      } else if (res.action === 'alert') openAlerts(t.symbol);
      else if (res.action === 'details') {
        setSelectedSymbol(t.symbol);
        setPanel('detail');
      }
    },
    [setTickerDecimals, removeTicker, setSelectedSymbol, setPanel, transferTicker, openAlerts]
  );

  const density = useMemo(
    () => dockRowDensity(settings.dockPosition, settings.dockThickness),
    [settings.dockPosition, settings.dockThickness]
  );
  const isCompact = density === 'compact';
  const d = rowDensity(density, settings.layout, settings.showCharts);

  useEffect(() => {
    const api = window.marketOverlay;
    if (!api) return;
    void api.getState().then((state) => {
      hydrate(state);
      document.documentElement.dataset.theme = state.settings.theme;
      void refreshQuotes(true);
    });
    const unsubShortcut = api.onShortcut((action) => {
      if (action === 'add-ticker') setPanel('add');
      else if (action === 'settings') setPanel('settings');
      else if (action === 'refresh') void refreshQuotes(true);
      else if (action === 'close-hide') {
        if (useAppStore.getState().panel !== 'none') setPanel('none');
        else void api.hide();
      } else if (action === 'escape') setPanel('none');
    });
    const unsubTray = api.onTrayAction((action) => {
      if (action === 'refresh') void refreshQuotes(true);
      else if (action === 'settings') setPanel('settings');
      else if (action === 'alerts') openAlerts();
      else if (typeof action === 'object' && action.type === 'watchlist') {
        setActiveWatchlist(action.id);
        void refreshQuotes(true);
      }
    });
    const unsubQuote = api.onQuoteUpdate((u) => {
      applyQuotePartial(u);
      checkAlertsThrottled();
    });
    const unsubStream = api.onCryptoStreamStatus((s) => setCryptoStream(s));
    const unsubUpdate = api.onUpdateStatus?.((s) => setUpdateStatus(s));
    // Main applied a thickness (tray, shortcut, native resize, other UI): mirror it.
    const unsubDock = api.onDockChanged?.((dk) => {
      useAppStore.setState((s) =>
        s.settings.dockThickness === dk.thickness
          ? s
          : { settings: { ...s.settings, dockThickness: dk.thickness } }
      );
    });
    const unsubReload = api.onStateReload(() => {
      void api.getState().then((state) => {
        hydrate(state);
        void refreshQuotes(true);
      });
    });
    return () => {
      unsubShortcut();
      unsubTray();
      unsubQuote();
      unsubStream();
      unsubUpdate?.();
      unsubDock?.();
      unsubReload();
    };
  }, []);

  // A row dropped on a tab is removed from this list before its dragend fires,
  // so also clear the drag state on any drop and whenever the list changes.
  useEffect(() => {
    const reset = () => {
      setDragIndex(null);
      setDropIndex(null);
    };
    window.addEventListener('drop', reset);
    window.addEventListener('dragend', reset);
    return () => {
      window.removeEventListener('drop', reset);
      window.removeEventListener('dragend', reset);
    };
  }, []);
  useEffect(() => {
    setDragIndex(null);
    setDropIndex(null);
  }, [activeWatchlistId]);

  // Ctrl+1…9: n-th watchlist; Ctrl+Tab / Ctrl+Shift+Tab: next / previous.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!(e.ctrlKey || e.metaKey) || e.altKey) return;
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
      const st = useAppStore.getState();
      let id: string | undefined;
      if (e.key === 'Tab') id = adjacentWatchlistId(st.watchlists, st.activeWatchlistId, e.shiftKey ? -1 : 1);
      else if (/^[1-9]$/.test(e.key) && !e.shiftKey) id = st.watchlists[Number(e.key) - 1]?.id;
      if (!id) return;
      e.preventDefault();
      if (id !== st.activeWatchlistId) {
        st.setActiveWatchlist(id);
        void refreshQuotes(true);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  useEffect(() => {
    document.documentElement.dataset.theme = settings.theme;
    document.documentElement.style.setProperty('--font-size', `${settings.fontSize}px`);
  }, [settings.theme, settings.fontSize]);

  useEffect(() => {
    if (hydrated) void refreshQuotes(true);
  }, [hydrated, activeWatchlistId, settings.refreshInterval, settings.displayCurrency]);

  useEffect(() => {
    if (hydrated) scheduleRefresh();
  }, [hydrated, settings.smartRefresh]);

  // Charts on/off or another timeframe: fetch right away.
  useEffect(() => {
    if (hydrated && settings.showCharts) void refreshSparklines(true);
  }, [hydrated, settings.showCharts, settings.chartTimeframe]);

  const marketLabel = useMemo(() => {
    const tickers = active?.tickers ?? [];
    const stock = tickers.find((t) => quotes[t.symbol] && quotes[t.symbol]?.type !== 'crypto');
    const q = stock ? quotes[stock.symbol] : tickers[0] ? quotes[tickers[0].symbol] : null;
    if (!q) return { state: 'UNKNOWN' as const, label: 'Status unknown', next: '' };
    const state = q.marketState;
    const labels: Record<string, string> = {
      REGULAR: 'Market open',
      PRE: 'Pre-market',
      POST: 'After hours',
      CLOSED: 'Market closed',
      CRYPTO_24_7: 'Crypto 24/7',
      UNKNOWN: 'Status unknown',
    };
    return {
      state,
      label: labels[state] || state,
      next: state === 'CLOSED' || state === 'POST' ? q.nextOpenLabel || '' : '',
    };
  }, [active, quotes]);

  const alertSymbols = useMemo(() => new Set(alerts.filter((a) => a.enabled).map((a) => a.symbol)), [alerts]);
  const activeAlertCount = alertSymbols.size ? alerts.filter((a) => a.enabled).length : 0;
  const sort = active?.sort ?? 'manual';
  const manual = sort === 'manual';
  const rows = useMemo(
    () => (active ? sortTickers(active.tickers, quotes, sort, settings.displayCurrency) : []),
    [active, quotes, sort, settings.displayCurrency]
  );

  const onRefresh = useCallback(() => void refreshQuotes(true), []);

  if (!hydrated) {
    return <div className="app"><div className="empty">Loading…</div></div>;
  }

  const rowClass =
    density === 'compact' ? 'row row-compact' : density === 'medium' ? 'row row-medium' : 'row';
  const src = providerStatus ? PROVIDER_SHORT[providerStatus.mode] ?? providerStatus.mode : null;

  return (
    <div
      className={`app density-${density}`}
      style={{ fontSize: settings.fontSize }}
      data-dock={settings.dockPosition}
      data-density={density}
    >
      <DockResizeHandle />
      <div className="titlebar">
        <span>Market Overlay</span>
        {appVersion && <span className="badge" title="Installed version">v{appVersion}</span>}
        {updateStatus?.state === 'ready' && (
          <button
            type="button"
            className="badge update-badge no-drag"
            title={`Version ${updateStatus.version} is downloaded. Click to restart and install.`}
            onClick={() => void window.marketOverlay.installUpdate()}
          >
            ↑ {updateStatus.version}
          </button>
        )}
        <div className="win-btns no-drag">
          <button type="button" className="icon-btn" title="Add (Ctrl+K)" onClick={() => setPanel('add')}>+</button>
          <button
            type="button"
            className={`icon-btn ${activeAlertCount ? 'has-alerts' : ''}`}
            title={activeAlertCount ? `Alerts (${activeAlertCount} active)` : 'Alerts'}
            onClick={() => (panel === 'alerts' ? setPanel('none') : openAlerts(selectedSymbol))}
          >
            <BellIcon size={11} />
          </button>
          <button type="button" className="icon-btn" title="Refresh" onClick={onRefresh}>{refreshing ? '…' : '↻'}</button>
          <button type="button" className="icon-btn" title="Settings" onClick={() => setPanel('settings')}>⚙</button>
          <button type="button" onClick={() => void window.marketOverlay.minimize()}>—</button>
          <button type="button" onClick={() => void window.marketOverlay.close()}>×</button>
        </div>
      </div>

      {!isCompact && (
        <div className="status-bar">
          <span className={`dot ${marketLabel.state.toLowerCase()}`} />
          <span>{marketLabel.label}</span>
          {marketLabel.next && <span title={marketLabel.next}>· {marketLabel.next}</span>}
          {settings.cryptoStreaming && (
            <span className={cryptoStream.connected ? 'stream-on' : ''} title="Crypto stream">
              · WS {cryptoStream.connected ? 'live' : 'off'}
            </span>
          )}
          {src && (
            <span
              className={providerStatus?.lastError ? 'src-warn' : ''}
              title={providerStatus?.lastError ? `Data source problem: ${providerStatus.lastError}` : 'Data source (Settings → Data source)'}
            >
              · {src}
              {providerStatus?.lastError ? ' ⚠' : ''}
            </span>
          )}
          {slowRefresh && (
            <span title="All markets in this list are closed: refreshing every 5 min until the next session (Settings)">
              · slow
            </span>
          )}
          {dataUnavailable && <span>· Data unavailable</span>}
          <span style={{ marginLeft: 'auto' }}>
            {lastUpdated ? new Date(lastUpdated).toLocaleTimeString() : '—'}
          </span>
        </div>
      )}

      <WatchlistTabs />
      {density === 'full' && <ListSummary />}

      <div className="list">
        {!active?.tickers.length && (
          <div className="empty">
            Empty watchlist. Press <kbd>Ctrl+K</kbd> to add tickers.
          </div>
        )}
        {rows.map((t) => {
          // Indices always refer to the stored (manual) order.
          const index = active!.tickers.indexOf(t);
          const q = quotes[t.symbol];
          return (
            <TickerRow
              key={t.symbol}
              t={t}
              q={q}
              quotes={quotes}
              target={settings.displayCurrency}
              d={d}
              spark={sparklines[`${t.symbol}:${settings.chartTimeframe}`]}
              hasAlert={alertSymbols.has(t.symbol)}
              draggable={manual}
              className={`${rowClass}${dragIndex === index ? ' dragging' : ''}${
                manual && dropIndex === index && dragIndex !== null && dragIndex !== index
                  ? dragIndex < index ? ' drop-after' : ' drop-before'
                  : ''
              }`}
              onSelect={() => setSelectedSymbol(t.symbol)}
              onContextMenu={(e) => {
                e.preventDefault();
                void onRowContextMenu(t, q?.price ?? 0);
              }}
              dragHandlers={{
                onDragStart: (e) => {
                  e.dataTransfer.setData(TICKER_DRAG_TYPE, t.symbol);
                  e.dataTransfer.effectAllowed = 'copyMove';
                  setDragIndex(index);
                },
                onDragEnd: () => {
                  setDragIndex(null);
                  setDropIndex(null);
                },
                onDragOver: (e) => {
                  // Reordering only in manual order; dropping on tabs always works.
                  if (dragIndex === null || !manual) return;
                  e.preventDefault();
                  e.dataTransfer.dropEffect = 'move';
                  if (dropIndex !== index) setDropIndex(index);
                },
                onDrop: (e) => {
                  e.preventDefault();
                  if (manual && dragIndex !== null && dragIndex !== index) reorderTicker(dragIndex, index);
                  setDragIndex(null);
                  setDropIndex(null);
                },
              }}
            />
          );
        })}
      </div>

      {panel === 'settings' && <SettingsPanel />}
      {panel === 'add' && <AddTickerModal />}
      {panel === 'alerts' && <AlertsPanel key={alertDraftSymbol ?? ''} />}
      {panel === 'detail' && selectedSymbol && <DetailPanel />}
    </div>
  );
}
