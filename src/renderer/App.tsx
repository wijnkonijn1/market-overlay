import React, { useEffect, useMemo, useCallback, useState } from 'react';
import { useAppStore } from './store/appStore';
import { SettingsPanel } from './components/SettingsPanel';
import { AddTickerModal } from './components/AddTickerModal';
import { DockResizeHandle } from './components/DockResizeHandle';
import { WatchlistTabs, startTickerDrag, endTickerDrag, readTickerDrag } from './components/WatchlistTabs';
import { GroupHeader } from './components/GroupHeader';
import { TickerRow, rowDensity, BellIcon } from './components/TickerRow';
import { ListSummary } from './components/ListSummary';
import { AlertsPanel } from './components/AlertsPanel';
import { DetailPanel } from './components/DetailPanel';
import { PROVIDER_SHORT } from './components/DataSourceSettings';
import { adjacentWatchlistId, ALL_LISTS_ID, isAllView, listsForView } from '../shared/watchlistOps';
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
  const watchlists = useAppStore((s) => s.watchlists);
  const toggleGroupCollapsed = useAppStore((s) => s.toggleGroupCollapsed);
  /** Row being dragged / hovered: list + index in that list's stored order. */
  const [drag, setDrag] = useState<{ listId: string; index: number } | null>(null);
  const [dropAt, setDropAt] = useState<{ listId: string; index: number } | null>(null);
  const allView = isAllView(activeWatchlistId);

  // Native right-click menu per row.
  const onRowContextMenu = useCallback(
    async (t: TickerItem, price: number, listId: string) => {
      const api = window.marketOverlay;
      if (!api?.showTickerContextMenu) return;
      const st = useAppStore.getState();
      const res = await api.showTickerContextMenu({
        symbol: t.symbol,
        displaySymbol: t.displaySymbol,
        decimals: t.decimals ?? null,
        autoLabel: autoDecimalsLabel(t.symbol, t.type, price),
        otherLists: st.watchlists
          .filter((w) => w.id !== listId)
          .map((w) => ({ id: w.id, name: w.name, has: w.tickers.some((x) => x.symbol === t.symbol) })),
      });
      if (!res) return;
      if (res.action === 'decimals') setTickerDecimals(t.symbol, res.decimals ?? undefined, listId);
      else if (res.action === 'remove') removeTicker(t.symbol, listId);
      else if (res.action === 'move' || res.action === 'copy') transferTicker(t.symbol, res.targetId, res.action, listId);
      else if (res.action === 'move-new') {
        // New list next to the current one; stay here and let the user name it.
        const id = useAppStore.getState().createWatchlist(undefined, { activate: false });
        transferTicker(t.symbol, id, 'move', listId);
        useAppStore.getState().setRenamingWatchlist(id);
      } else if (res.action === 'alert') openAlerts(t.symbol);
      else if (res.action === 'details') {
        setSelectedSymbol(t.symbol, listId);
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
        s.settings.dockThickness === dk.thickness && (!dk.position || s.settings.dockPosition === dk.position)
          ? s
          : {
              settings: {
                ...s.settings,
                dockThickness: dk.thickness,
                ...(dk.position ? { dockPosition: dk.position } : {}),
              },
            }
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
      setDrag(null);
      setDropAt(null);
      endTickerDrag();
    };
    window.addEventListener('drop', reset);
    window.addEventListener('dragend', reset);
    return () => {
      window.removeEventListener('drop', reset);
      window.removeEventListener('dragend', reset);
    };
  }, []);
  useEffect(() => {
    setDrag(null);
    setDropAt(null);
  }, [activeWatchlistId]);

  // Docked: the title bar starts a dock drag (to another edge or floating)
  // instead of a native window move.
  const docked = settings.dockPosition !== 'floating';
  const [dockDragging, setDockDragging] = useState(false);
  const dockDragRef = React.useRef(false);
  const endTitleDrag = useCallback((cancel: boolean) => {
    if (!dockDragRef.current) return;
    dockDragRef.current = false;
    setDockDragging(false);
    void window.marketOverlay?.dockDragEnd?.(cancel);
  }, []);
  const onTitlePointerDown = useCallback(
    (e: React.PointerEvent<HTMLDivElement>) => {
      if (!docked || e.button !== 0) return;
      if ((e.target as HTMLElement).closest('button, select, input, .no-drag')) return;
      e.preventDefault();
      e.currentTarget.setPointerCapture(e.pointerId);
      dockDragRef.current = true;
      setDockDragging(true);
      void window.marketOverlay?.dockDragStart?.().then((ok) => {
        if (!ok && dockDragRef.current) {
          dockDragRef.current = false;
          setDockDragging(false);
        }
      });
    },
    [docked]
  );
  useEffect(() => {
    if (!dockDragging) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') endTitleDrag(true);
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [dockDragging, endTitleDrag]);

  // Ctrl+1…9: n-th watchlist; Ctrl+Tab / Ctrl+Shift+Tab: next / previous.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!(e.ctrlKey || e.metaKey) || e.altKey) return;
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
      const st = useAppStore.getState();
      let id: string | undefined;
      const withAll = st.settings.showAllTab;
      if (e.key === 'Tab') id = adjacentWatchlistId(st.watchlists, st.activeWatchlistId, e.shiftKey ? -1 : 1, withAll);
      else if (e.key === '0' && !e.shiftKey && withAll) id = ALL_LISTS_ID;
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
    const tickers = listsForView(watchlists, activeWatchlistId).flatMap((w) => w.tickers);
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
  }, [watchlists, activeWatchlistId, quotes]);

  const alertSymbols = useMemo(() => new Set(alerts.filter((a) => a.enabled).map((a) => a.symbol)), [alerts]);
  const activeAlertCount = alertSymbols.size ? alerts.filter((a) => a.enabled).length : 0;
  // One section per list: the active list, or every list in the All tab.
  const sections = useMemo(
    () =>
      listsForView(watchlists, activeWatchlistId).map((w) => ({
        list: w,
        manual: (w.sort ?? 'manual') === 'manual',
        rows: sortTickers(w.tickers, quotes, w.sort, settings.displayCurrency),
      })),
    [watchlists, activeWatchlistId, quotes, settings.displayCurrency]
  );
  const collapsed = new Set(settings.collapsedGroups ?? []);
  const totalRows = sections.reduce((n, sct) => n + sct.list.tickers.length, 0);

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
      <div
        className={`titlebar${dockDragging ? ' dragging' : ''}`}
        title={docked ? 'Drag to another screen edge, or to the middle to make it a floating window (Esc cancels)' : undefined}
        onPointerDown={onTitlePointerDown}
        onPointerUp={() => endTitleDrag(false)}
        onLostPointerCapture={() => endTitleDrag(false)}
      >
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

      <div className={`list${allView ? ' list-all' : ''}`}>
        {totalRows === 0 && (
          <div className="empty">
            {allView ? 'No tickers in any list yet.' : 'Empty watchlist.'} Press <kbd>Ctrl+K</kbd> to add tickers.
          </div>
        )}
        {sections.map(({ list, manual, rows }) => {
          const isCollapsed = allView && collapsed.has(list.id);
          const headerDrop = allView && dropAt?.listId === list.id && dropAt.index === -1;
          return (
            <React.Fragment key={list.id}>
              {allView && (
                <GroupHeader
                  list={list}
                  quotes={quotes}
                  target={settings.displayCurrency}
                  collapsed={isCollapsed}
                  compact={density !== 'full'}
                  dropActive={headerDrop}
                  onToggle={() => toggleGroupCollapsed(list.id)}
                  onOpen={() => {
                    setActiveWatchlist(list.id);
                    void refreshQuotes(true);
                  }}
                  dropHandlers={{
                    // Drop a row from another list on a header: move it there (Ctrl = copy).
                    onDragOver: (e) => {
                      if (!drag || drag.listId === list.id) return;
                      e.preventDefault();
                      e.dataTransfer.dropEffect = e.ctrlKey ? 'copy' : 'move';
                      if (!headerDrop) setDropAt({ listId: list.id, index: -1 });
                    },
                    onDragLeave: () => setDropAt((x) => (x?.listId === list.id && x.index === -1 ? null : x)),
                    onDrop: (e) => {
                      const src = readTickerDrag(e);
                      e.preventDefault();
                      if (src && src.from !== list.id) transferTicker(src.symbol, list.id, e.ctrlKey ? 'copy' : 'move', src.from);
                      setDrag(null);
                      setDropAt(null);
                      endTickerDrag();
                    },
                  }}
                />
              )}
              {allView && !isCollapsed && list.tickers.length === 0 && <div className="group-empty">Empty list</div>}
              {!isCollapsed &&
                rows.map((t) => {
                  // Indices always refer to the stored (manual) order of this list.
                  const index = list.tickers.indexOf(t);
                  const q = quotes[t.symbol];
                  const isDragged = drag?.listId === list.id && drag.index === index;
                  const sameList = drag?.listId === list.id;
                  const isDrop = dropAt?.listId === list.id && dropAt.index === index && drag !== null && !isDragged;
                  return (
                    <TickerRow
                      key={`${list.id}:${t.symbol}`}
                      t={t}
                      q={q}
                      quotes={quotes}
                      target={settings.displayCurrency}
                      d={d}
                      spark={sparklines[`${t.symbol}:${settings.chartTimeframe}`]}
                      hasAlert={alertSymbols.has(t.symbol)}
                      draggable={manual}
                      className={`${rowClass}${isDragged ? ' dragging' : ''}${
                        isDrop ? (sameList ? (drag!.index < index ? ' drop-after' : ' drop-before') : ' drop-into') : ''
                      }`}
                      onSelect={() => setSelectedSymbol(t.symbol, list.id)}
                      onContextMenu={(e) => {
                        e.preventDefault();
                        void onRowContextMenu(t, q?.price ?? 0, list.id);
                      }}
                      dragHandlers={{
                        onDragStart: (e) => {
                          startTickerDrag(e, t.symbol, list.id);
                          setDrag({ listId: list.id, index });
                        },
                        onDragEnd: () => {
                          setDrag(null);
                          setDropAt(null);
                          endTickerDrag();
                        },
                        onDragOver: (e) => {
                          if (!drag) return;
                          // Same list: reorder (manual order only). Other list (All tab): move there.
                          if (drag.listId === list.id ? !manual : !allView) return;
                          e.preventDefault();
                          e.dataTransfer.dropEffect = drag.listId === list.id ? 'move' : e.ctrlKey ? 'copy' : 'move';
                          if (dropAt?.listId !== list.id || dropAt.index !== index) setDropAt({ listId: list.id, index });
                        },
                        onDrop: (e) => {
                          e.preventDefault();
                          if (drag) {
                            if (drag.listId === list.id) {
                              if (manual && drag.index !== index) reorderTicker(drag.index, index, list.id);
                            } else if (allView) {
                              const src = readTickerDrag(e);
                              if (src) transferTicker(src.symbol, list.id, e.ctrlKey ? 'copy' : 'move', src.from);
                            }
                          }
                          setDrag(null);
                          setDropAt(null);
                          endTickerDrag();
                        },
                      }}
                    />
                  );
                })}
            </React.Fragment>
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
