import React from 'react';
import { useAppStore } from '../store/appStore';
import type { RefreshInterval, Theme, LayoutMode, DisplayCurrency, DockPosition, Timeframe } from '../../shared/types';
import { UpdateSettings } from './UpdateSettings';
import {
  MIN_DOCK_THICKNESS,
  MAX_DOCK_THICKNESS,
  COMPACT_DOCK_THRESHOLD,
  MEDIUM_DOCK_THRESHOLD,
} from '../../shared/dockBounds';
import { refreshLabel } from '../utils/format';
import { DataSourceSettings } from './DataSourceSettings';
import { scheduleRefresh, refreshQuotes } from '../services/marketService';
import { MAX_WATCHLIST_NAME, isAllView } from '../../shared/watchlistOps';

const REFRESH_OPTIONS: RefreshInterval[] = [5, 10, 30, 60, 300, 900, 0];
const DOCK_OPTIONS: { value: DockPosition; label: string }[] = [
  { value: 'floating', label: 'Floating' },
  { value: 'left', label: 'Left' },
  { value: 'right', label: 'Right' },
  { value: 'top', label: 'Top' },
  { value: 'bottom', label: 'Bottom' },
];

export function SettingsPanel() {
  const setPanel = useAppStore((s) => s.setPanel);
  const settings = useAppStore((s) => s.settings);
  const update = useAppStore((s) => s.updateSettings);
  const watchlists = useAppStore((s) => s.watchlists);
  const createWatchlist = useAppStore((s) => s.createWatchlist);
  const renameWatchlist = useAppStore((s) => s.renameWatchlist);
  const deleteWatchlist = useAppStore((s) => s.deleteWatchlist);
  const moveWatchlist = useAppStore((s) => s.moveWatchlist);
  const activeWatchlistId = useAppStore((s) => s.activeWatchlistId);
  const setActiveWatchlist = useAppStore((s) => s.setActiveWatchlist);

  return (
    <div className="side-panel settings-panel">
      <div className="panel-header">
        <h3>Settings</h3>
        <button type="button" className="icon-btn" onClick={() => setPanel('none')}>×</button>
      </div>

      <label className="setting">
        <span>Transparency ({settings.transparency}%)</span>
        <input
          type="range" min={20} max={100} value={settings.transparency}
          onChange={(e) => update({ transparency: Number(e.target.value) })}
        />
      </label>

      <label className="setting row">
        <span>Always on top</span>
        <input type="checkbox" checked={settings.alwaysOnTop}
          onChange={(e) => update({ alwaysOnTop: e.target.checked })} />
      </label>

      <label className="setting">
        <span>Refresh interval</span>
        <select
          value={settings.refreshInterval}
          onChange={(e) => {
            update({ refreshInterval: Number(e.target.value) as RefreshInterval });
            setTimeout(scheduleRefresh, 0);
          }}
        >
          {REFRESH_OPTIONS.map((v) => (
            <option key={v} value={v}>{refreshLabel(v)}</option>
          ))}
        </select>
      </label>
      <label className="setting row">
        <span>Slow down when markets are closed</span>
        <input
          type="checkbox"
          checked={settings.smartRefresh}
          onChange={(e) => {
            update({ smartRefresh: e.target.checked });
            setTimeout(scheduleRefresh, 0);
          }}
        />
      </label>
      <p className="hint">
        When every market in the list (and every alert) is closed, quotes refresh every 5 min, and
        normal speed resumes when the first session (pre-market included) starts.
      </p>

      <DataSourceSettings />

      <label className="setting row">
        <span>Show mini charts (rows from 300px wide)</span>
        <input type="checkbox" checked={settings.showCharts}
          onChange={(e) => update({ showCharts: e.target.checked })} />
      </label>
      <label className="setting">
        <span>Chart period</span>
        <select
          aria-label="Chart period"
          value={settings.chartTimeframe}
          disabled={!settings.showCharts}
          onChange={(e) => update({ chartTimeframe: e.target.value as Timeframe })}
        >
          {(['1D', '5D', '1M', '3M', '6M', '1Y', '5Y'] as Timeframe[]).map((tf) => (
            <option key={tf} value={tf}>{tf === '1D' ? '1D (incl. pre-market & after hours)' : tf}</option>
          ))}
        </select>
      </label>

      <label className="setting">
        <span>Layout</span>
        <select value={settings.layout}
          onChange={(e) => update({ layout: e.target.value as LayoutMode })}>
          <option value="compact">Compact</option>
          <option value="detailed">Detailed</option>
        </select>
      </label>

      <label className="setting">
        <span>Theme</span>
        <select value={settings.theme}
          onChange={(e) => update({ theme: e.target.value as Theme })}>
          <option value="dark">Dark</option>
          <option value="light">Light</option>
          <option value="transparent">Transparent</option>
        </select>
      </label>

      <label className="setting">
        <span>Display currency</span>
        <select value={settings.displayCurrency}
          onChange={(e) => update({ displayCurrency: e.target.value as DisplayCurrency })}>
          <option value="native">Native (currency of each ticker)</option>
          <option value="EUR">EUR</option>
          <option value="USD">USD</option>
          <option value="GBP">GBP</option>
        </select>
      </label>
      <p className="hint">
        Prices, positions and totals are converted with Yahoo exchange rates. With Native, list totals are shown per
        currency. Percent changes never change.
      </p>

      <h4 style={{ margin: '12px 0 6px', fontSize: 12 }}>Dock / snap</h4>
      <label className="setting">
        <span>Dock position</span>
        <select
          value={settings.dockPosition}
          onChange={(e) => update({ dockPosition: e.target.value as DockPosition })}
        >
          {DOCK_OPTIONS.map((o) => (
            <option key={o.value} value={o.value}>{o.label}</option>
          ))}
        </select>
      </label>
      <label className="setting row">
        <span>Reserve screen space (maximize stops at overlay)</span>
        <input
          type="checkbox"
          checked={settings.reserveWorkArea}
          disabled={settings.dockPosition === 'floating'}
          onChange={(e) => update({ reserveWorkArea: e.target.checked })}
        />
      </label>
      <p className="hint">
        When enabled and docked, other windows maximize only up to the overlay edge
        (system work area shrinks like a taskbar). Linux/X11: EWMH struts. Windows: AppBar
        (SHAppBarMessage). macOS: edge snap only — OS does not allow third-party reservation.
      </p>

      <label className="setting">
        <span>Dock thickness ({settings.dockThickness}px)</span>
        <input
          type="range"
          min={MIN_DOCK_THICKNESS}
          max={MAX_DOCK_THICKNESS}
          step={10}
          value={settings.dockThickness}
          disabled={settings.dockPosition === 'floating'}
          onChange={(e) => update({ dockThickness: Number(e.target.value) })}
        />
      </label>
      <div className="thickness-controls no-drag">
        <button
          type="button"
          title="Smaller (Ctrl+Alt+[)"
          disabled={settings.dockPosition === 'floating' || settings.dockThickness <= MIN_DOCK_THICKNESS}
          onClick={() => update({ dockThickness: Math.max(MIN_DOCK_THICKNESS, settings.dockThickness - 10) })}
        >
          −
        </button>
        <input
          type="number"
          aria-label="Dock thickness in px"
          min={MIN_DOCK_THICKNESS}
          max={MAX_DOCK_THICKNESS}
          step={10}
          key={settings.dockThickness}
          defaultValue={settings.dockThickness}
          disabled={settings.dockPosition === 'floating'}
          onKeyDown={(e) => {
            if (e.key === 'Enter') (e.target as HTMLInputElement).blur();
          }}
          onBlur={(e) => {
            const v = Number(e.target.value);
            if (Number.isFinite(v) && v !== settings.dockThickness) {
              update({ dockThickness: Math.min(MAX_DOCK_THICKNESS, Math.max(MIN_DOCK_THICKNESS, Math.round(v))) });
            }
          }}
        />
        <span>px</span>
        <button
          type="button"
          title="Larger (Ctrl+Alt+])"
          disabled={settings.dockPosition === 'floating' || settings.dockThickness >= MAX_DOCK_THICKNESS}
          onClick={() => update({ dockThickness: Math.min(MAX_DOCK_THICKNESS, settings.dockThickness + 10) })}
        >
          +
        </button>
        <button type="button" title="Open folder with dock.log" onClick={() => void window.marketOverlay.openLogFolder?.()}>
          Log
        </button>
      </div>
      <p className="hint">
        Width when docked left/right, height when top/bottom. Drag the inner edge of the
        docked window to resize, use −/+ or type a value, tray “Dock smaller/larger”, or
        Ctrl+Alt+[ / Ctrl+Alt+]. From {COMPACT_DOCK_THRESHOLD}px: ticker + price + %; below that ticker + price only;
        from {MEDIUM_DOCK_THRESHOLD}px also the absolute change and name.
        Disabled while floating.
      </p>

      <h4 style={{ margin: '12px 0 6px', fontSize: 12 }}>Crypto</h4>
      <label className="setting row">
        <span>Live crypto streaming</span>
        <input
          type="checkbox"
          checked={settings.cryptoStreaming}
          onChange={(e) => update({ cryptoStreaming: e.target.checked })}
        />
      </label>
      <p className="hint">Binance public WebSocket for crypto mids; stocks still poll Yahoo.</p>

      <h4 style={{ margin: '12px 0 6px', fontSize: 12 }}>Watchlists</h4>
      <div className="wl-manage">
        {watchlists.map((w, i) => (
          <div key={w.id} className={`wl-manage-row ${w.id === activeWatchlistId ? 'active' : ''}`}>
            <input
              type="text"
              aria-label={`Name of ${w.name}`}
              defaultValue={w.name}
              key={w.name}
              maxLength={MAX_WATCHLIST_NAME}
              onBlur={(e) => {
                if (e.target.value.trim() !== w.name) renameWatchlist(w.id, e.target.value);
              }}
              onKeyDown={(e) => {
                if (e.key === 'Enter') (e.target as HTMLInputElement).blur();
              }}
            />
            <span className="wl-count" title="Tickers">{w.tickers.length}</span>
            <button
              type="button"
              className="icon-btn"
              title="Show this list"
              disabled={w.id === activeWatchlistId}
              onClick={() => {
                setActiveWatchlist(w.id);
                void refreshQuotes(true);
              }}
            >
              ◉
            </button>
            <button type="button" className="icon-btn" title="Move up" disabled={i === 0} onClick={() => moveWatchlist(w.id, -1)}>↑</button>
            <button
              type="button"
              className="icon-btn"
              title="Move down"
              disabled={i === watchlists.length - 1}
              onClick={() => moveWatchlist(w.id, 1)}
            >
              ↓
            </button>
            <button
              type="button"
              className="icon-btn"
              title={watchlists.length > 1 ? 'Delete list' : 'The last list cannot be deleted'}
              disabled={watchlists.length <= 1}
              onClick={() => {
                if (w.tickers.length && !window.confirm(`Delete "${w.name}" and its ${w.tickers.length} ticker(s)?`)) return;
                const wasActive = w.id === activeWatchlistId;
                deleteWatchlist(w.id);
                if (wasActive) void refreshQuotes(true);
              }}
            >
              ×
            </button>
          </div>
        ))}
      </div>
      <label className="setting row">
        <span>Show “All” tab (every list, grouped)</span>
        <input
          type="checkbox"
          checked={settings.showAllTab}
          onChange={(e) => {
            update({ showAllTab: e.target.checked });
            if (!e.target.checked && isAllView(activeWatchlistId) && watchlists[0]) {
              setActiveWatchlist(watchlists[0].id);
              void refreshQuotes(true);
            }
          }}
        />
      </label>
      <p className="hint">
        All tab: click a list header to collapse it, double-click to open the list; drop a row on another list’s header
        to move it there. Ctrl+0 opens All.
      </p>
      <p className="hint">
        Tabs: double-click to rename, right-click for more. Drag a ticker onto a tab to move it (Ctrl = copy).
        Ctrl+1…9 or Ctrl+Tab switches lists.
      </p>
      <div className="btn-row">
        <button type="button" className="btn" onClick={() => void window.marketOverlay.exportWatchlists('json')}>
          Export JSON
        </button>
        <button type="button" className="btn" onClick={() => void window.marketOverlay.exportWatchlists('csv')}>
          Export CSV
        </button>
        <button type="button" className="btn ghost" onClick={() => void window.marketOverlay.importWatchlists('merge')}>
          Import merge…
        </button>
        <button type="button" className="btn ghost" onClick={() => void window.marketOverlay.importWatchlists('replace')}>
          Import replace…
        </button>
        <button type="button" className="btn ghost" onClick={() => {
          createWatchlist();
          void refreshQuotes(true);
        }}>
          New list
        </button>
      </div>

      <label className="setting row">
        <span>Minimize to tray on close</span>
        <input type="checkbox" checked={settings.minimizeToTray}
          onChange={(e) => update({ minimizeToTray: e.target.checked })} />
      </label>
      <label className="setting row">
        <span>Start with OS</span>
        <input type="checkbox" checked={settings.startWithOS}
          onChange={(e) => update({ startWithOS: e.target.checked })} />
      </label>

      <UpdateSettings />
    </div>
  );
}
