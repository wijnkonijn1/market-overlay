import React, { useEffect, useMemo, useCallback, useState } from 'react';
import { useAppStore } from './store/appStore';
import { SettingsPanel } from './components/SettingsPanel';
import { AddTickerModal } from './components/AddTickerModal';
import { DockResizeHandle } from './components/DockResizeHandle';
import { WatchlistTabs, TICKER_DRAG_TYPE } from './components/WatchlistTabs';
import { adjacentWatchlistId } from '../shared/watchlistOps';
import {
  formatTickerPrice,
  formatTickerChange,
  formatPercentChange,
  autoDecimalsLabel,
  DECIMAL_CHOICES,
} from './utils/format';
import { refreshQuotes, scheduleRefresh } from './services/marketService';
import { dockRowDensity } from '../shared/dockBounds';
import type { TickerItem, Quote } from '../shared/types';

const ROW_HINT = 'Drag to reorder, or onto a tab to move (Ctrl = copy)\nRight-click: decimals / move / copy / remove';

/** Row tooltip for a quote with an extended-hours trade. */
function extendedTooltip(t: TickerItem, q: Quote): string {
  const x = q.extended!;
  const label = x.session === 'PRE' ? 'Pre-market' : 'After hours';
  const at = x.time ? ` (${new Date(x.time).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })})` : '';
  return `${label}${at}: ${formatTickerPrice(t, x.price, q.currency)} ${formatTickerChange(t, x.price, x.change, x.changePercent)} · close ${formatTickerPrice(t, x.basePrice, q.currency)}`;
}

export function App() {
  // Version comes from the main process (app.getVersion() = package.json), never hardcoded.
  const [appVersion, setAppVersion] = useState<string>('');
  useEffect(() => {
    void window.marketOverlay?.getVersion?.().then((v) => setAppVersion(String(v || ''))).catch(() => {});
  }, []);
  const hydrated = useAppStore((s) => s.hydrated);
  const hydrate = useAppStore((s) => s.hydrate);
  const watchlists = useAppStore((s) => s.watchlists);
  const activeWatchlistId = useAppStore((s) => s.activeWatchlistId);
  const setActiveWatchlist = useAppStore((s) => s.setActiveWatchlist);
  const settings = useAppStore((s) => s.settings);
  const quotes = useAppStore((s) => s.quotes);
  const panel = useAppStore((s) => s.panel);
  const setPanel = useAppStore((s) => s.setPanel);
  const selectedSymbol = useAppStore((s) => s.selectedSymbol);
  const setSelectedSymbol = useAppStore((s) => s.setSelectedSymbol);
  const removeTicker = useAppStore((s) => s.removeTicker);
  const refreshing = useAppStore((s) => s.refreshing);
  const lastUpdated = useAppStore((s) => s.lastUpdated);
  const dataUnavailable = useAppStore((s) => s.dataUnavailable);
  const cryptoStream = useAppStore((s) => s.cryptoStream);
  const applyQuotePartial = useAppStore((s) => s.applyQuotePartial);
  const setCryptoStream = useAppStore((s) => s.setCryptoStream);
  const active = useAppStore((s) => s.activeWatchlist());
  const setTickerDecimals = useAppStore((s) => s.setTickerDecimals);
  const transferTicker = useAppStore((s) => s.transferTicker);
  const reorderTicker = useAppStore((s) => s.reorderTicker);
  const [dragIndex, setDragIndex] = useState<number | null>(null);
  const [dropIndex, setDropIndex] = useState<number | null>(null);
  const selectedTicker = active?.tickers.find((t) => t.symbol === selectedSymbol);

  // Native right-click menu per row: Decimals (Auto / 0–8), Details, Remove.
  const onRowContextMenu = useCallback(
    async (t: TickerItem, price: number) => {
      const api = window.marketOverlay;
      if (!api?.showTickerContextMenu) return;
      const res = await api.showTickerContextMenu({
        symbol: t.symbol,
        displaySymbol: t.displaySymbol,
        decimals: t.decimals ?? null,
        autoLabel: autoDecimalsLabel(t.symbol, t.type, price),
        otherLists: useAppStore
          .getState()
          .watchlists.filter((w) => w.id !== useAppStore.getState().activeWatchlistId)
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
      }
      else if (res.action === 'details') {
        setSelectedSymbol(t.symbol);
        setPanel('detail');
      }
    },
    [setTickerDecimals, removeTicker, setSelectedSymbol, setPanel, transferTicker]
  );

  const density = useMemo(
    () => dockRowDensity(settings.dockPosition, settings.dockThickness),
    [settings.dockPosition, settings.dockThickness]
  );
  const isCompact = density === 'compact';
  // compact (<150): symbol + price; medium (150–299): + % change only;
  // full (≥300): + absolute change and name (unless layout=compact)
  const showChange = density !== 'compact';
  const percentOnly = density === 'medium';
  const showName = density === 'full' && settings.layout !== 'compact';

  useEffect(() => {
    const api = window.marketOverlay;
    if (!api) return;
    void api.getState().then((state) => {
      hydrate(state);
      document.documentElement.dataset.theme = state.settings.theme;
      void refreshQuotes(true);
      scheduleRefresh();
    });
    const unsubShortcut = api.onShortcut((action) => {
      if (action === 'add-ticker') setPanel('add');
      else if (action === 'settings') setPanel('settings');
      else if (action === 'refresh') void refreshQuotes(true);
      else if (action === 'close-hide') {
        if (panel !== 'none') setPanel('none');
        else void api.hide();
      } else if (action === 'escape') setPanel('none');
    });
    const unsubTray = api.onTrayAction((action) => {
      if (action === 'refresh') void refreshQuotes(true);
      else if (action === 'settings') setPanel('settings');
      else if (typeof action === 'object' && action.type === 'watchlist') {
        setActiveWatchlist(action.id);
        void refreshQuotes(true);
      }
    });
    const unsubQuote = api.onQuoteUpdate((u) => applyQuotePartial(u));
    const unsubStream = api.onCryptoStreamStatus((s) => setCryptoStream(s));
    // Main applied a thickness (tray, shortcut, native resize, other UI): mirror it.
    const unsubDock = api.onDockChanged?.((d) => {
      useAppStore.setState((s) =>
        s.settings.dockThickness === d.thickness
          ? s
          : { settings: { ...s.settings, dockThickness: d.thickness } }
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
    if (hydrated) {
      void refreshQuotes(true);
      scheduleRefresh();
    }
  }, [hydrated, activeWatchlistId, settings.refreshInterval]);

  const marketLabel = useMemo(() => {
    const tickers = active?.tickers ?? [];
    const stock = tickers.find((t) => quotes[t.symbol]?.type !== 'crypto');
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

  const onRefresh = useCallback(() => void refreshQuotes(true), []);

  if (!hydrated) {
    return <div className="app"><div className="empty">Loading…</div></div>;
  }

  const rowClass =
    density === 'compact' ? 'row row-compact' : density === 'medium' ? 'row row-medium' : 'row';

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
        <div className="win-btns no-drag">
          <button type="button" className="icon-btn" title="Add (Ctrl+K)" onClick={() => setPanel('add')}>+</button>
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
          {dataUnavailable && <span>· Data unavailable</span>}
          <span style={{ marginLeft: 'auto' }}>
            {lastUpdated ? new Date(lastUpdated).toLocaleTimeString() : '—'}
          </span>
        </div>
      )}

      <WatchlistTabs />

      <div className="list">
        {!active?.tickers.length && (
          <div className="empty">
            Empty watchlist. Press <kbd>Ctrl+K</kbd> to add tickers.
          </div>
        )}
        {active?.tickers.map((t, index) => {
          const q = quotes[t.symbol];
          const up = (q?.change ?? 0) >= 0;
          const ext = q?.extended;
          const extTitle = q && ext ? extendedTooltip(t, q) : undefined;
          return (
            <div
              key={t.symbol}
              className={`${rowClass}${dragIndex === index ? ' dragging' : ''}${
                dropIndex === index && dragIndex !== null && dragIndex !== index
                  ? dragIndex < index ? ' drop-after' : ' drop-before'
                  : ''
              }`}
              draggable
              onDragStart={(e) => {
                e.dataTransfer.setData(TICKER_DRAG_TYPE, t.symbol);
                e.dataTransfer.effectAllowed = 'copyMove';
                setDragIndex(index);
              }}
              onDragEnd={() => {
                setDragIndex(null);
                setDropIndex(null);
              }}
              onDragOver={(e) => {
                if (dragIndex === null) return;
                e.preventDefault();
                e.dataTransfer.dropEffect = 'move';
                if (dropIndex !== index) setDropIndex(index);
              }}
              onDrop={(e) => {
                e.preventDefault();
                if (dragIndex !== null && dragIndex !== index) reorderTicker(dragIndex, index);
                setDragIndex(null);
                setDropIndex(null);
              }}
              onClick={() => setSelectedSymbol(t.symbol)}
              title={extTitle ? `${extTitle}\n${ROW_HINT}` : ROW_HINT}
              onContextMenu={(e) => {
                e.preventDefault();
                void onRowContextMenu(t, q?.price ?? 0);
              }}
            >
              <div className="sym-block">
                <div className="sym-line">
                  <div className="sym">{t.displaySymbol}</div>
                  {ext && (
                    <span className={`ext-tag ${ext.session.toLowerCase()}`} title={extTitle}>
                      {ext.session === 'PRE' ? 'PRE' : 'AH'}
                    </span>
                  )}
                </div>
                {showName && <div className="name">{q?.name || t.name || t.symbol}</div>}
                {showName && ext?.session === 'POST' && (
                  <div className={`ext-line ${ext.change >= 0 ? 'up' : 'down'}`}>
                    After hours {formatTickerPrice(t, ext.price, q?.currency)}{' '}
                    {formatPercentChange(ext.changePercent)}
                  </div>
                )}
              </div>
              <div className="price">{q ? formatTickerPrice(t, q.price, q.currency) : '—'}</div>
              {showChange && (
                <div
                  className={`chg ${up ? 'up' : 'down'}`}
                  title={q && percentOnly ? formatTickerChange(t, q.price, q.change, q.changePercent) : undefined}
                >
                  {q
                    ? percentOnly
                      ? formatPercentChange(q.changePercent)
                      : formatTickerChange(t, q.price, q.change, q.changePercent)
                    : '—'}
                </div>
              )}
            </div>
          );
        })}
      </div>

      {panel === 'settings' && <SettingsPanel />}
      {panel === 'add' && <AddTickerModal />}
      {panel === 'detail' && selectedSymbol && (
        <div className="side-panel">
          <div className="panel-header">
            <h3>{selectedSymbol}</h3>
            <button type="button" className="icon-btn" onClick={() => setPanel('none')}>×</button>
          </div>
          {selectedTicker && (
            <label className="setting row no-drag">
              <span>Decimals</span>
              <select
                aria-label="Price decimals"
                value={selectedTicker.decimals === undefined ? 'auto' : String(selectedTicker.decimals)}
                onChange={(e) =>
                  setTickerDecimals(
                    selectedTicker.symbol,
                    e.target.value === 'auto' ? undefined : Number(e.target.value)
                  )
                }
              >
                <option value="auto">
                  Auto ({autoDecimalsLabel(selectedTicker.symbol, selectedTicker.type, quotes[selectedSymbol]?.price ?? 0)})
                </option>
                {DECIMAL_CHOICES.map((d) => (
                  <option key={d} value={String(d)}>{d}</option>
                ))}
              </select>
            </label>
          )}
          {quotes[selectedSymbol] ? (
            <div className="hint">
              <div>
                Price:{' '}
                {formatTickerPrice(
                  selectedTicker ?? { symbol: selectedSymbol },
                  quotes[selectedSymbol].price,
                  quotes[selectedSymbol].currency
                )}
              </div>
              <div>
                Change:{' '}
                {formatTickerChange(
                  selectedTicker ?? { symbol: selectedSymbol },
                  quotes[selectedSymbol].price,
                  quotes[selectedSymbol].change,
                  quotes[selectedSymbol].changePercent
                )}
              </div>
              {quotes[selectedSymbol].extended && (() => {
                const x = quotes[selectedSymbol].extended!;
                const tk = selectedTicker ?? { symbol: selectedSymbol };
                const cur = quotes[selectedSymbol].currency;
                return (
                  <>
                    <div>
                      {x.session === 'PRE' ? 'Pre-market' : 'After hours'}:{' '}
                      {formatTickerPrice(tk, x.price, cur)} ({formatTickerChange(tk, x.price, x.change, x.changePercent)})
                      {x.time ? ` · ${new Date(x.time).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}` : ''}
                    </div>
                    <div>Last close: {formatTickerPrice(tk, x.basePrice, cur)}</div>
                  </>
                );
              })()}
              <div>State: {quotes[selectedSymbol].marketState}</div>
              {quotes[selectedSymbol].nextOpenLabel && (
                <div>Next open: {quotes[selectedSymbol].nextOpenLabel}</div>
              )}
              {quotes[selectedSymbol].exchange && <div>Exchange: {quotes[selectedSymbol].exchange}</div>}
              {quotes[selectedSymbol].delayed && <div>Delayed data</div>}
            </div>
          ) : (
            <div className="hint">No quote loaded.</div>
          )}
        </div>
      )}
    </div>
  );
}
