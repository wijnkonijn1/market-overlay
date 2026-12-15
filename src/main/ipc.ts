import {
  ipcMain,
  BrowserWindow,
  Menu,
  shell,
  Notification,
  app,
  dialog,
} from 'electron';
import fs from 'fs/promises';
import { IPC } from '../shared/ipc';
import type {
  WatchlistExportFormat,
  WatchlistImportMode,
  QuotePartialUpdate,
  CryptoStreamStatus,
  DockState,
  TickerContextMenuRequest,
  TickerContextMenuResult,
  WatchlistContextMenuRequest,
  ProviderStatus,
  WatchlistContextMenuResult,
} from '../shared/ipc';
import { DECIMAL_CHOICES } from '../shared/priceFormat';
import type { PersistedState, Timeframe, DockPosition, DataProvider, WatchlistSort } from '../shared/types';
import { SORT_LABELS } from '../shared/positions';
import { symbolsForView, ALL_LISTS_ID } from '../shared/watchlistOps';
import * as persist from './store';
import { marketDataService } from './market/ProviderRouter';
import {
  applyAlwaysOnTop,
  applyOpacity,
  getDisplayBoundsForWindow,
  getFloatingSize,
  floatingBoundsNear,
  saveWindowState,
} from './windowState';
import { initDockDrag, startDockDrag, endDockDrag } from './dock/dockDrag';
import { rebuildTrayMenu } from './tray';
import { checkForUpdates, installUpdate } from './updater';
import { applyDock, isApplyingDock, type DockApplyResult } from './dock/workAreaReserve';
import { dockLog, getDockLogDir } from './dock/dockLog';
import { cryptoStream } from './market/CryptoStream';
import { getNextOpenTime } from './market/marketHours';
import {
  serializeWatchlistsJson,
  serializeWatchlistsCsv,
  parseWatchlistsJson,
  parseWatchlistsCsv,
  applyWatchlistImport,
} from '../shared/watchlistIO';
import { isCryptoSymbol } from '../shared/cryptoMap';
import { platformDockSupport, clampThickness, DEFAULT_DOCK_THICKNESS } from '../shared/dockBounds';

let mainWindowRef: BrowserWindow | null = null;
let lastDockResult: DockApplyResult | null = null;

export function setMainWindow(win: BrowserWindow | null): void {
  mainWindowRef = win;
}

export function getMainWindow(): BrowserWindow | null {
  return mainWindowRef;
}

function send(channel: string, payload?: unknown): void {
  const win = getMainWindow();
  if (win && !win.isDestroyed()) win.webContents.send(channel, payload);
}

/** Apply settings.dataProvider / finnhubApiKey to the quote router. */
export function syncMarketProviderFromState(): void {
  const s = persist.getAll().settings;
  marketDataService.configure({ dataProvider: s.dataProvider, finnhubApiKey: s.finnhubApiKey });
}

export function syncCryptoStreamFromState(): void {
  const state = persist.getAll();
  if (!state.settings.cryptoStreaming) {
    cryptoStream.disconnect();
    const status: CryptoStreamStatus = {
      connected: false,
      streaming: false,
      symbols: [],
    };
    send(IPC.EVENT_CRYPTO_STREAM_STATUS, status);
    return;
  }
  // Crypto of the visible list, or of every list in the All tab.
  const symbols = symbolsForView(state.watchlists, state.activeWatchlistId).filter(isCryptoSymbol);
  cryptoStream.setSymbols(symbols);
}

/** Monotonic seq so concurrent thickness applies only keep the latest. */
let dockApplySeq = 0;
let dockApplyChain: Promise<void> = Promise.resolve();

export function isDockApplyInProgress(): boolean {
  return isApplyingDock();
}

/**
 * Apply dock from persisted settings.
 * Concurrent calls are serialized; superseded (older) applies are skipped so a
 * shrink cannot be overwritten by an in-flight larger-thickness AppBar re-assert.
 */
export async function applyDockFromSettings(win?: BrowserWindow | null): Promise<void> {
  const seq = ++dockApplySeq;
  const run = async () => {
    if (seq !== dockApplySeq) return; // newer apply already queued
    const target = win ?? getMainWindow();
    if (!target || target.isDestroyed()) return;
    const settings = persist.get('settings');
    const displayBounds = getDisplayBoundsForWindow(target);
    const position = settings.dockPosition ?? 'floating';
    const thickness = settings.dockThickness ?? DEFAULT_DOCK_THICKNESS;
    const reserve = settings.reserveWorkArea !== false && position !== 'floating';
    const result = await applyDock(target, displayBounds, position, thickness, reserve);
    if (seq !== dockApplySeq) return; // superseded while applying
    lastDockResult = result;
    // Docked: the bar can't be moved natively (it would slide away and snap
    // back); dragging the title bar goes through the dock drag instead.
    if (!target.isDestroyed()) target.setMovable?.(position === 'floating');
    dockLog('applied', `${result.detail} bounds=${JSON.stringify(target.isDestroyed() ? null : target.getBounds())}`);
  };
  const next = dockApplyChain.then(run, run);
  dockApplyChain = next.catch(() => {});
  await next;
}

/**
 * Single entry point for every thickness change (drag, slider, +/- buttons,
 * numeric input, tray, keyboard shortcut, adopted native resize).
 * Persists, applies, tells the renderer, logs with a source tag.
 */
export async function requestDockThickness(thickness: number, source: string): Promise<number> {
  const before = persist.get('settings').dockThickness;
  const t = clampThickness(Number(thickness));
  dockLog('request', `source=${source} requested=${thickness} clamped=${t} previous=${before}`);
  const settings = { ...persist.get('settings'), dockThickness: t, dockThicknessUserSet: true };
  persist.set('settings', settings);
  await applyDockFromSettings();
  const win = getMainWindow();
  if (win && !win.isDestroyed()) {
    dockLog('request', `source=${source} done: window=${JSON.stringify(win.getBounds())}`);
  }
  send(IPC.EVENT_DOCK_CHANGED, { thickness: t, position: settings.dockPosition });
  rebuildTrayMenu();
  return t;
}

/** Step the thickness by `delta` px (tray / shortcuts / +- buttons). */
export function stepDockThickness(delta: number, source: string): Promise<number> {
  const cur = persist.get('settings').dockThickness ?? DEFAULT_DOCK_THICKNESS;
  return requestDockThickness(cur + delta, source);
}

/** Undocked from a dock: back to the remembered floating size/place. */
function restoreFloatingBounds(rect?: { x: number; y: number; width: number; height: number }): void {
  const win = getMainWindow();
  if (!win || win.isDestroyed()) return;
  win.setBounds(rect ?? floatingBoundsNear(win.getBounds()));
  saveWindowState(win);
}

export function registerIpcHandlers(): void {
  initDockDrag({
    getWindow: () => getMainWindow(),
    getSettings: () => {
      const s = persist.get('settings');
      return { dockPosition: s.dockPosition ?? 'floating', dockThickness: s.dockThickness ?? DEFAULT_DOCK_THICKNESS };
    },
    getFloatingSize: () => getFloatingSize(),
    applyDrop: async (t) => {
      const win = getMainWindow();
      if (!win || win.isDestroyed()) return;
      const position: DockPosition = t.kind === 'edge' ? t.edge : 'floating';
      // Edge on another display: move there first so the dock (and the
      // AppBar) is computed for that display.
      if (t.kind === 'edge') win.setBounds(t.rect);
      persist.set('settings', { ...persist.get('settings'), dockPosition: position });
      await applyDockFromSettings(win);
      if (t.kind === 'floating') restoreFloatingBounds(t.rect);
      send(IPC.EVENT_DOCK_CHANGED, { thickness: persist.get('settings').dockThickness, position });
      rebuildTrayMenu();
    },
    log: (tag, m) => dockLog(tag, m),
  });

  cryptoStream.setHandlers(
    (update: QuotePartialUpdate) => send(IPC.EVENT_QUOTE_UPDATE, update),
    (status: CryptoStreamStatus) => send(IPC.EVENT_CRYPTO_STREAM_STATUS, status)
  );

  ipcMain.handle(IPC.WINDOW_MINIMIZE, (e) => {
    BrowserWindow.fromWebContents(e.sender)?.minimize();
  });
  ipcMain.handle(IPC.WINDOW_MAXIMIZE, (e) => {
    const win = BrowserWindow.fromWebContents(e.sender);
    if (!win) return false;
    if (win.isMaximized()) win.unmaximize();
    else win.maximize();
    return win.isMaximized();
  });
  ipcMain.handle(IPC.WINDOW_CLOSE, (e) => {
    const win = BrowserWindow.fromWebContents(e.sender);
    const settings = persist.get('settings');
    if (settings?.minimizeToTray) win?.hide();
    else {
      (app as any).isQuitting = true;
      win?.close();
    }
  });
  ipcMain.handle(IPC.WINDOW_IS_MAXIMIZED, (e) =>
    BrowserWindow.fromWebContents(e.sender)?.isMaximized() ?? false
  );
  ipcMain.handle(IPC.WINDOW_SET_ALWAYS_ON_TOP, (e, value: boolean) => {
    const win = BrowserWindow.fromWebContents(e.sender);
    if (!win) return false;
    return applyAlwaysOnTop(win, value);
  });
  ipcMain.handle(IPC.WINDOW_GET_ALWAYS_ON_TOP, (e) =>
    BrowserWindow.fromWebContents(e.sender)?.isAlwaysOnTop() ?? false
  );
  ipcMain.handle(IPC.WINDOW_SET_OPACITY, (e, percent: number) => {
    const win = BrowserWindow.fromWebContents(e.sender);
    if (!win) return 1;
    return applyOpacity(win, percent);
  });
  ipcMain.handle(IPC.WINDOW_GET_BOUNDS, (e) =>
    BrowserWindow.fromWebContents(e.sender)?.getBounds()
  );
  ipcMain.handle(IPC.WINDOW_SET_BOUNDS, (e, bounds) => {
    const win = BrowserWindow.fromWebContents(e.sender);
    if (win && bounds) win.setBounds(bounds);
  });

  ipcMain.handle(IPC.APP_QUIT, () => {
    (app as any).isQuitting = true;
    app.quit();
  });
  ipcMain.handle(IPC.APP_HIDE, (e) => BrowserWindow.fromWebContents(e.sender)?.hide());
  ipcMain.handle(IPC.APP_SHOW, (e) => {
    const win = BrowserWindow.fromWebContents(e.sender);
    win?.show();
    win?.focus();
  });
  ipcMain.handle(IPC.APP_SET_LOGIN_ITEM, (_e, openAtLogin: boolean) => {
    try {
      app.setLoginItemSettings({ openAtLogin: Boolean(openAtLogin), path: process.execPath });
      return app.getLoginItemSettings().openAtLogin;
    } catch {
      return false;
    }
  });
  ipcMain.handle(IPC.APP_GET_LOGIN_ITEM, () => {
    try {
      return app.getLoginItemSettings().openAtLogin;
    } catch {
      return false;
    }
  });
  ipcMain.handle(IPC.APP_GET_VERSION, () => app.getVersion());
  ipcMain.handle(IPC.TICKER_CONTEXT_MENU, (e, req: TickerContextMenuRequest) =>
    showTickerContextMenu(BrowserWindow.fromWebContents(e.sender), req)
  );
  ipcMain.handle(IPC.WATCHLIST_CONTEXT_MENU, (e, req: WatchlistContextMenuRequest) =>
    showWatchlistContextMenu(BrowserWindow.fromWebContents(e.sender), req)
  );
  ipcMain.handle(IPC.APP_OPEN_LOG_FOLDER, () => openDockLogFolder());
  ipcMain.on?.(IPC.DOCK_UI_LOG, (_e, msg: string) => dockLog('ui', String(msg).slice(0, 500)));
  ipcMain.handle(IPC.APP_NOTIFY, (_e, payload: { title: string; body: string }) => {
    if (!Notification.isSupported()) return false;
    new Notification({
      title: payload.title || 'Market Overlay',
      body: payload.body || '',
    }).show();
    return true;
  });

  ipcMain.handle(IPC.STORE_GET_ALL, () => persist.getAll());
  ipcMain.handle(IPC.STORE_SET_ALL, async (_e, state: PersistedState) => {
    // Dock fields + window bounds are main-owned; a (debounced, possibly stale)
    // renderer snapshot must never re-apply an old thickness.
    persist.setAllFromRenderer(state);
    rebuildTrayMenu();
    syncCryptoStreamFromState();
    syncMarketProviderFromState();
  });
  ipcMain.handle(IPC.STORE_GET, (_e, key: keyof PersistedState) => persist.get(key));
  ipcMain.handle(IPC.STORE_SET, async (_e, key: keyof PersistedState, value: unknown) => {
    if (key === 'settings') persist.mergeSettingsFromRenderer(value as PersistedState['settings']);
    else if (key !== 'window') persist.set(key, value as never);
    if (key === 'watchlists' || key === 'activeWatchlistId') {
      rebuildTrayMenu();
      syncCryptoStreamFromState();
    }
    if (key === 'settings') {
      syncCryptoStreamFromState();
      syncMarketProviderFromState();
    }
  });

  ipcMain.handle(IPC.MARKET_SEARCH, async (_e, query: string) => marketDataService.search(query));
  ipcMain.handle(IPC.MARKET_QUOTE, async (_e, symbol: string) => marketDataService.getQuote(symbol));
  ipcMain.handle(IPC.MARKET_QUOTES, async (_e, symbols: string[]) =>
    marketDataService.getQuotes(symbols)
  );
  ipcMain.handle(IPC.MARKET_HISTORY, async (_e, symbol: string, timeframe: Timeframe) =>
    marketDataService.getHistory(symbol, timeframe)
  );
  ipcMain.handle(IPC.MARKET_STATUS, async (_e, symbol: string) =>
    marketDataService.getMarketStatus(symbol)
  );
  ipcMain.handle(IPC.UPDATE_CHECK, () => checkForUpdates());
  ipcMain.handle(IPC.UPDATE_INSTALL, () => installUpdate());
  ipcMain.handle(IPC.MARKET_TEST_PROVIDER, async (_e, mode: DataProvider, key: string) =>
    marketDataService.test(mode, key)
  );
  ipcMain.handle(IPC.MARKET_PROVIDER_STATUS, (): ProviderStatus => ({
    mode: marketDataService.mode,
    lastError: marketDataService.lastError,
  }));
  ipcMain.handle(IPC.MARKET_NEXT_OPEN, async (_e, symbol: string, exchange?: string) =>
    getNextOpenTime(symbol, exchange)
  );

  ipcMain.handle(IPC.DOCK_SET, async (_e, position: DockPosition) => {
    // Keep the stored thickness: deriving it from the (floating) window size
    // made the dock open at the floating width (420+).
    const wasDocked = persist.get('settings').dockPosition !== 'floating';
    const settings = { ...persist.get('settings'), dockPosition: position };
    persist.set('settings', settings);
    await applyDockFromSettings();
    if (position === 'floating' && wasDocked) restoreFloatingBounds();
    // Keep the renderer (title bar drag mode, density) in sync whoever changed it.
    send(IPC.EVENT_DOCK_CHANGED, { thickness: settings.dockThickness, position });
    rebuildTrayMenu();
    return settings;
  });
  ipcMain.handle(IPC.DOCK_DRAG_START, () => startDockDrag());
  ipcMain.handle(IPC.DOCK_DRAG_END, async (_e, cancel?: boolean) => {
    const t = await endDockDrag(Boolean(cancel));
    return t ? { kind: t.kind, edge: t.kind === 'edge' ? t.edge : null } : null;
  });
  ipcMain.handle(IPC.DOCK_GET, (): DockState => {
    const s = persist.get('settings');
    return {
      position: s.dockPosition,
      reserveWorkArea: s.reserveWorkArea,
      thickness: s.dockThickness,
      workAreaReserved: lastDockResult?.workAreaReserved ?? false,
      platformSupport: platformDockSupport(),
    };
  });
  ipcMain.handle(IPC.DOCK_RESERVE, async (_e, reserve: boolean) => {
    const settings = { ...persist.get('settings'), reserveWorkArea: Boolean(reserve) };
    persist.set('settings', settings);
    await applyDockFromSettings();
    return settings;
  });
  ipcMain.handle(IPC.DOCK_SET_THICKNESS, async (_e, thickness: number, source?: string) =>
    requestDockThickness(Number(thickness), `renderer:${source || 'ui'}`)
  );

  ipcMain.handle(IPC.WATCHLIST_EXPORT, async (e, format: WatchlistExportFormat) => {
    const win = BrowserWindow.fromWebContents(e.sender);
    const state = persist.getAll();
    const result = await dialog.showSaveDialog(win!, {
      title: 'Export watchlists',
      defaultPath: format === 'json' ? 'watchlists.json' : 'watchlists.csv',
      filters:
        format === 'json'
          ? [{ name: 'JSON', extensions: ['json'] }]
          : [{ name: 'CSV', extensions: ['csv'] }],
    });
    if (result.canceled || !result.filePath) return { ok: false, canceled: true };
    const content =
      format === 'json'
        ? serializeWatchlistsJson(state.watchlists)
        : serializeWatchlistsCsv(state.watchlists);
    await fs.writeFile(result.filePath, content, 'utf8');
    return { ok: true, path: result.filePath };
  });

  ipcMain.handle(IPC.WATCHLIST_IMPORT, async (e, mode: WatchlistImportMode) => {
    const win = BrowserWindow.fromWebContents(e.sender);
    const result = await dialog.showOpenDialog(win!, {
      title: 'Import watchlists',
      filters: [
        { name: 'Watchlist files', extensions: ['json', 'csv'] },
        { name: 'All files', extensions: ['*'] },
      ],
      properties: ['openFile'],
    });
    if (result.canceled || !result.filePaths?.[0]) return { ok: false, canceled: true };
    const filePath = result.filePaths[0];
    const text = await fs.readFile(filePath, 'utf8');
    const imported = filePath.toLowerCase().endsWith('.csv')
      ? parseWatchlistsCsv(text)
      : parseWatchlistsJson(text);
    const state = persist.getAll();
    const watchlists = applyWatchlistImport(
      state.watchlists,
      imported,
      mode === 'replace' ? 'replace' : 'merge'
    );
    const activeWatchlistId = state.activeWatchlistId === ALL_LISTS_ID || watchlists.some((w) => w.id === state.activeWatchlistId)
      ? state.activeWatchlistId
      : watchlists[0].id;
    persist.setAll({ ...state, watchlists, activeWatchlistId });
    rebuildTrayMenu();
    syncCryptoStreamFromState();
    send(IPC.EVENT_STATE_RELOAD);
    return { ok: true, count: watchlists.length };
  });
}

/** Open <userData>/logs in Explorer/Finder (creates it if needed). */
export async function openDockLogFolder(): Promise<string | null> {
  const dir = getDockLogDir();
  if (!dir) return null;
  try {
    await fs.mkdir(dir, { recursive: true });
    dockLog('ui', 'open log folder');
    await shell.openPath(dir);
  } catch { /* ignore */ }
  return dir;
}

/**
 * Native right-click menu for a ticker row (native so it is never clipped by a
 * narrow dock). Resolves with the chosen action, or null if dismissed.
 */
export function showTickerContextMenu(
  win: BrowserWindow | null,
  req: TickerContextMenuRequest
): Promise<TickerContextMenuResult> {
  return new Promise((resolve) => {
    let done = false;
    const finish = (r: TickerContextMenuResult) => {
      if (done) return;
      done = true;
      resolve(r);
    };
    const cur = req.decimals ?? null;
    const decimalsItems: Electron.MenuItemConstructorOptions[] = [
      {
        label: `Auto (${req.autoLabel})`,
        type: 'radio',
        checked: cur === null,
        click: () => finish({ action: 'decimals', decimals: null }),
      },
      { type: 'separator' },
      ...DECIMAL_CHOICES.map((d): Electron.MenuItemConstructorOptions => ({
        label: String(d),
        type: 'radio',
        checked: cur === d,
        click: () => finish({ action: 'decimals', decimals: d }),
      })),
    ];
    const others = req.otherLists ?? [];
    const listItems = (mode: 'move' | 'copy'): Electron.MenuItemConstructorOptions[] => {
      const items: Electron.MenuItemConstructorOptions[] = others.map((l) => ({
        label: l.has ? `${l.name}  (already in list)` : l.name,
        // Copying into a list that already has it does nothing; moving still
        // removes it from the current list.
        enabled: mode === 'move' || !l.has,
        click: () => finish({ action: mode, targetId: l.id }),
      }));
      if (mode === 'move') {
        if (items.length) items.push({ type: 'separator' });
        items.push({ label: 'New list…', click: () => finish({ action: 'move-new' }) });
      }
      return items.length ? items : [{ label: '(no other lists)', enabled: false }];
    };
    const menu = Menu.buildFromTemplate([
      { label: req.displaySymbol || req.symbol, enabled: false },
      { type: 'separator' },
      { label: 'Decimals', submenu: decimalsItems },
      { label: 'Details / position…', click: () => finish({ action: 'details' }) },
      { label: 'Add alert…', click: () => finish({ action: 'alert' }) },
      { type: 'separator' },
      { label: 'Move to', submenu: listItems('move') },
      { label: 'Copy to', submenu: listItems('copy') },
      { type: 'separator' },
      { label: 'Remove from watchlist', click: () => finish({ action: 'remove' }) },
    ]);
    menu.popup({
      window: win ?? undefined,
      // On Windows the click can be delivered after the close callback, so
      // only treat it as "dismissed" if no item fired shortly after closing.
      callback: () => setTimeout(() => finish(null), 300),
    });
  });
}

/** Right-click menu on a watchlist tab. Delete asks for confirmation first. */
export function showWatchlistContextMenu(
  win: BrowserWindow | null,
  req: WatchlistContextMenuRequest
): Promise<WatchlistContextMenuResult> {
  return new Promise((resolve) => {
    let done = false;
    const finish = (r: WatchlistContextMenuResult) => {
      if (done) return;
      done = true;
      resolve(r);
    };
    const confirmDelete = () => {
      if (req.tickerCount === 0) return finish({ action: 'delete' });
      const opts: Electron.MessageBoxSyncOptions = {
        type: 'warning',
        buttons: ['Delete', 'Cancel'],
        defaultId: 1,
        cancelId: 1,
        title: 'Delete watchlist',
        message: `Delete "${req.name}"?`,
        detail: `Its ${req.tickerCount} ticker${req.tickerCount === 1 ? '' : 's'} will be removed. Tickers in other lists are kept.`,
      };
      const choice = win ? dialog.showMessageBoxSync(win, opts) : dialog.showMessageBoxSync(opts);
      finish(choice === 0 ? { action: 'delete' } : null);
    };
    const menu = Menu.buildFromTemplate([
      { label: req.name, enabled: false },
      { type: 'separator' },
      { label: 'Rename…', click: () => finish({ action: 'rename' }) },
      { label: 'Move left', enabled: req.canMoveLeft, click: () => finish({ action: 'left' }) },
      { label: 'Move right', enabled: req.canMoveRight, click: () => finish({ action: 'right' }) },
      {
        label: 'Sort',
        submenu: (Object.keys(SORT_LABELS) as WatchlistSort[]).map((k) => ({
          label: SORT_LABELS[k],
          type: 'radio' as const,
          checked: (req.sort ?? 'manual') === k,
          click: () => finish({ action: 'sort', sort: k }),
        })),
      },
      { type: 'separator' },
      { label: 'New list…', click: () => finish({ action: 'new' }) },
      {
        label: req.canDelete ? 'Delete list…' : 'Delete list (last list)',
        enabled: req.canDelete,
        click: confirmDelete,
      },
    ]);
    menu.popup({
      window: win ?? undefined,
      callback: () => setTimeout(() => finish(null), 300),
    });
  });
}
