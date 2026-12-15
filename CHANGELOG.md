# Changelog

## 2.0.0 — 2026-12-15

New major version: Electron 31 → 45 and yahoo-finance2 v2 → v4 under the hood, plus drag-to-dock.

### New
- **Drag a docked bar to another edge, like the taskbar.** Grab the title bar of the docked bar:
  - Drag it to the **left, right, top or bottom** edge (also on another monitor) and release: it docks there, keeping its thickness.
  - Drag it to the **middle** and release: it becomes a floating window again, at its last floating size, under the mouse.
  - A translucent **preview** shows where it will land. The bar itself stays put until you release.
  - **Esc** cancels the drag.

### Fixes
- **Dragging a docked bar** no longer makes it slide along with the mouse and then snap back. A docked bar can no longer be moved natively; the title bar starts the dock drag above instead.
- **Floating size is kept.** Undocking (by dragging or via Settings) restores the floating window's last size and place. Before, the docked bounds (full screen height) overwrote the floating size.

### Under the hood
- **Electron 31 → 45** (Chromium 156, Node.js 24). Electron 31 no longer got security updates. electron-builder 26 and electron-updater 6.8 come along.
  - The Windows build check now expects the DLLs Electron 45 ships: `libEGL.dll` and `libGLESv2.dll` are gone and `dxcompiler.dll` was added.
- **yahoo-finance2 v2 → v4**: v2 was no longer maintained and printed a warning. v4 uses a `new YahooFinance()` instance with notices turned off.
  - Charts now ask for a start date instead of `range`. v4 doesn't accept `range`, and the library already rejected it before, so charts silently fell back to Yahoo direct (HTTP). The 1D chart shows the last trading day, including pre-market.

## 1.5.0 — 2026-12-11

### New
- **"All" tab**: every stock, ETF and crypto from all watchlists on one tab, grouped per watchlist. It's the first tab; **Ctrl+0** opens it, and so does the tray (Watchlists → All).
  - **Each list has a header** with its name, number of tickers, average day change and, if you entered positions, the value and today's P/L.
  - **Click a header** to collapse or expand that list (remembered). **Double-click** opens the list in its own tab. **Collapse all / Expand all** is in the summary bar.
  - **Each list keeps its own sort order.** A ticker that is in several lists appears under each of them, but is fetched only once.
  - **Rows work as usual and always act on the list they belong to:** detail/position, alerts, decimals, move/copy, remove. The detail view shows which list it is.
  - **Dragging:** drag a row within its list to reorder it (manual sort), onto a row or header of another list to move it there, and hold **Ctrl** to copy.
  - **The summary bar** shows the totals of all lists together. Up/down and the average count every ticker once.
  - **Ctrl+K** adds to the first list by default; you can pick another list.
  - Charts, alerts and the crypto stream cover every list while the All tab is open.
  - **Settings → Watchlists → Show "All" tab** turns the tab off.

## 1.4.0 — 2026-12-11

### New
- **Choose the data source in the app** (Settings → Data source):
  - **Automatic (Yahoo)**: as before, the yahoo-finance2 library with a fallback to Yahoo's direct HTTP endpoint.
  - **Yahoo Finance (library)** or **Yahoo Finance (direct HTTP)**: only that one, with no fallback. Handy when one of them keeps failing.
  - **Finnhub (API key)**: real-time US stocks/ETFs with your own free key (finnhub.io, 60 requests/min). European stocks, indices, forex, crypto, search and charts keep using Yahoo, as does any symbol Finnhub can't serve (or when the key or limit is a problem).
  - **Test connection** checks the choice right away. The status bar shows the current source, plus ⚠ with an explanation when there's a problem. The detail view shows the source of each ticker.
- **Price alerts with Windows notifications**: the bell in the title bar, right-click a ticker → **Add alert…**, or the tray → **Alerts…**.
  - Conditions: price above / below, or day change % above / below.
  - **Once** (switches itself off) or **Repeat** (re-arms when the price moves back, so no notification every 30 s).
  - A new alert that is already true at creation waits for the next crossing.
  - Alerts are checked at every refresh, also for tickers in other lists and while the app sits in the tray. Crypto alerts react to the live stream.
  - Rows with an active alert show a small bell.
- **Positions**: in the detail view (click a ticker), enter a quantity and optionally an average purchase price. The row then shows the position's value, today's P/L and the total return in %.
- **Summary bar per list** (wide layout): number of tickers up/down, average day change, and with positions the total value, today's P/L and total P/L. With "Native" currency there's one line per currency.
- **Sorting per list**: Manual (drag), Day change ↓/↑, Ticker A–Z, Position value ↓. Available in the summary bar and via right-click on a tab. Dragging onto another tab keeps working in sorted lists.
- **Display currency works now** (Settings → Display currency: Native / EUR / USD / GBP). Prices, changes, positions and totals are converted with Yahoo exchange rates. LSE prices in pence (GBp) now show correctly as pounds, also in Native.
- **Mini charts** per row (wide layout) with a dashed line at the previous close, and a larger chart in the detail view. Settings → Chart period: 1D (includes pre-market and after hours), 5D, 1M … 5Y. Charts are fetched at most every 5 min (1D) and less often for longer periods.
- **Exchange holidays and early closes**: NYSE/Nasdaq (incl. Good Friday, Thanksgiving, Juneteenth, and the 13:00 early closes around Independence Day, Thanksgiving and Christmas), Euronext, Xetra and LSE (incl. bank holidays and substitute days). Tokyo and Hong Kong get the year-end closures. The status and "Opens …" are now right on holidays too.
- **Smart refresh** (Settings, on by default): when every market in the list and every alert is closed, the app refreshes every 5 min instead of every 30 s, and switches back to normal speed when the first session starts (pre-market included). The status bar then shows "· slow".
- **Automatic updates** (Settings → Updates): the installed version checks GitHub for a new release at start-up and every 6 hours, downloads it in the background and installs it when you restart. You get a notification, a "↑ version" button in the title bar and "Restart to update" in the tray. "Check now" checks manually. The portable .exe can't update itself.

### Changes
- **Installer names** no longer contain spaces: `MarketOverlay-1.4.0-x64-Setup.exe` / `-Portable.exe`. This is needed for auto-update, because GitHub replaces spaces in file names.
- **Release workflow** also uploads `latest.yml` and the `.blockmap`, which the updater needs.
- **JSON/CSV export/import** also includes quantity, average cost (CSV columns `quantity`, `costPrice`) and the sort order. Older files import as before.
- **Right-click menu on a ticker**: added **Details / position…** and **Add alert…**.
- **Right-click menu on a tab**: added **Sort ▸**.

## 1.3.0 — 2026-12-11

### New
- **Multiple watchlists to group stocks** (for example Tech / Europe / Dividend / Crypto).
  - **Tabs:** the **+** at the end of the tab bar creates a new list, and you can type its name straight away. Double-click a tab to rename it. Right-click a tab for **Rename**, **Move left / right**, **New list** and **Delete list** (asks for confirmation if the list has tickers; the last list can't be deleted).
  - **Moving stocks:** right-click a stock and choose **Move to ▸** or **Copy to ▸** another list, or **Move to ▸ New list…**. Settings such as decimals come along.
  - **Drag and drop:** drag a row to change the order. Drop a row on a tab to move it to that list; hold **Ctrl** while dropping to copy.
  - **Keyboard:** **Ctrl+1…9** opens the n-th list, **Ctrl+Tab / Ctrl+Shift+Tab** goes to the next / previous list.
  - **Add ticker (Ctrl+K):** when you have more than one list, pick which list the ticker goes into.
  - **Settings → Watchlists:** rename, reorder (↑/↓), show and delete lists in one place.
  - The tabs are now also visible in narrow docks (below 300px), smaller and scrollable.
  - The tray menu shows all lists. Export/import (JSON/CSV) already included all lists.

## 1.2.0 — 2026-10-26

### New
- **Pre-market and after-hours prices for US stocks.** Before this, a US ticker only moved at the 15:30 (Brussels) open.
  - **Pre-market (04:00–09:30 ET):** the row shows the latest pre-market price, and the change/% is measured against the last close (the move since the close). A yellow **PRE** tag sits next to the ticker.
  - **After hours (16:00–20:00 ET, and overnight until the next pre-market):** the main price stays on the regular close with the day's change. A blue **AH** tag is shown, and wide rows add an "After hours $… ±…%" line.
  - Hovering a row shows the extended price, its change, the time and the last close. The detail view shows the same.
  - Narrow docks (below 300px) show the tag as a small coloured dot so the ticker keeps its space.
  - Works with both data sources: yahoo-finance2 (`preMarketPrice`/`postMarketPrice`) and the HTTP fallback (`includePrePost` bars). Extended trades older than the last regular trade are ignored, so stale values never show during the regular session.

### Fixes
- **Wrong % change from the HTTP fallback.** It used a 5-day range, so `chartPreviousClose` was the close from 5 trading days earlier and the "daily" % was really a 5-day change. It now uses `range=1d` with the prior session's close.
- **Overnight status.** Yahoo's `PREPRE`/`POSTPOST` (20:00–04:00 ET) showed as "Pre-market"/"After hours". It now shows "Market closed" with the next open.
- **Partial batches.** If yahoo-finance2 returns only some symbols, the missing ones are now fetched over HTTP right away, instead of showing "—" until the next refresh.

### Performance
- **No more unused chart downloads.** Each refresh (every 30 s by default) also fetched 1D history for up to 20 tickers, but no chart is rendered anywhere. Those requests are gone. That cuts Yahoo traffic by up to about 20 requests per refresh and lowers the chance of 429 rate limiting slowing the quotes.

## 1.1.9 — 2026-10-09

### New
- **Decimals per ticker.** You can set how many decimals each ticker shows (0–8), or leave it on Auto.
  - **Right-click a row:** native menu with **Decimals ▸ Auto / 0–8**, **Details**, and **Remove from watchlist**. Before this, right-click removed the ticker straight away.
  - **Detail view** (click a row): **Decimals** dropdown.
  - **Auto:** forex (`…=X` / currency) 4; stocks, ETFs and indices 2; crypto and other prices below 1 keep up to 6.
  - Applies to the price and the absolute change in every row layout, including compact, and in the detail view (which now also shows Change). Percent change stays at 2 decimals.
  - Saved with the watchlist and included in JSON/CSV export and import. CSV has a new `decimals` column; an empty value means Auto. Older files without the column import as Auto. CSV import now reads columns by header name.
- **% change from 150px.** A docked strip now shows ticker + price + % change from **150px** thickness (previously 200px).
  - **Below 150px:** ticker + price only.
  - **150–299px:** ticker + price + % change in a tighter font and padding. Hover the % to see the absolute change.
  - **300px and up:** full rows with the absolute change, % change and name.
  - The price and % never wrap or get cut off; only a long ticker name can be shortened with "…". The scrollbar is thinner in narrow docks.

## 1.1.8 — 2026-10-09

### Fixes
- **The dock can now be made narrower on Windows (right dock in particular).**
  - On Windows, Electron gives a resizable frameless window a native ~5 px resize border inside every edge. On a right dock that border sits on the 6 px HTML drag handle at the inner (left) edge, so Windows started a *native* resize and the renderer never saw the pointer. When the native resize ended, the `resized` listener re-applied the *persisted* (old) thickness and the dock snapped back.
  - Native resizes are now **adopted** as the new thickness, and the AppBar follows. Nothing is re-applied while a native resize is still in progress (`will-resize` … `resized`).
  - Fixed a leak in the "applying" guard: overlapping applies (drag bursts, rapid clicks) could leave `isApplyingDock()` stuck at true.
  - The drag handle is now 10 px, explicitly `-webkit-app-region: no-drag`, z-index 1000, with a visible grip and resize cursor.
  - `setBounds` is checked against `getBounds`. On a mismatch it logs, unmaximizes if needed, drops the minimum size and retries once.
- **More ways to resize:**
  - Settings: numeric input plus −/+ buttons (10 px steps) next to the slider.
  - Tray: “Dock smaller (−10px)” and “Dock larger (+10px)”.
  - Keyboard: Ctrl+Alt+[ / Ctrl+Alt+] (in the app, and globally when the shortcut is free).
  - All of these go through one main-process entry point (`requestDockThickness`), and the renderer is kept in sync.
- **Diagnostics:** `dock.log` in `<userData>/logs`. On Windows that is `%APPDATA%\market-overlay\logs\dock.log`, and it rotates at 1 MB. It records every thickness request with its source, `setBounds` requested vs got, AppBar QUERYPOS/SETPOS rects, the reserve verify, re-apply/adopt decisions, native resize start/end, and drag start/end from the UI. Open it from the tray (“Open log folder”) or the Settings “Log” button.

## 1.1.7 — 2026-10-09

### Fixes
- **Header showed "v1.1.3" in every build**: the badge was hardcoded. It now shows `app.getVersion()` (via the `app:getVersion` IPC / preload), so it always matches package.json.
- **Dock grew back after shrinking**:
  - Right/bottom docks: the drag handle used `clientX/clientY`. The window moves under the pointer while a right/bottom dock shrinks, so the delta collapsed and the dock bounced back toward its start size. Now uses `screenX/screenY` (`computeDragThickness`).
  - The renderer's debounced full-state save (`store:setAll`, also fired on every quote refresh) could write a stale `dockThickness` back and re-apply it. Dock fields (`dockPosition`, `dockThickness`, `reserveWorkArea`) and window bounds are now owned by the main process; they only change through the `dock:*` IPC.
  - `dock:set` no longer resets the thickness to the current (floating) window width.
  - Reapply-on-move/resize is now a separate module (`dock/reapply.ts`), and it always re-applies the persisted thickness.
- **Default dock thickness 420 → 210 px.** A one-time migration moves stored settings still at the old default (never user-changed) to 210. Values the user set are kept. Row-density thresholds moved to compact < 200 px and medium < 300 px, so 210 shows symbol + price + change.
- **Clean upgrades on Windows** (`build/installer.nsh`):
  - Before installing, the installer closes both `Market Overlay.exe` (≤ 1.1.3) and `MarketOverlay.exe`.
  - It removes a leftover old-name exe and re-points existing desktop/Start-menu shortcuts at the current exe.
  - On start, the app detects other running Market Overlay main processes (e.g. a pre-1.1.6 copy in the tray, or an old portable) and offers to close them.
- Tests: an integration test (mocked Electron, Windows AppBar path) covers a drag shrink with a stale renderer save and OS events, then runs all timers. Also new: drag-math, migration and instance-detection tests.

## 1.1.6 — 2026-10-09

### Fixes
- **Reserved screen space now always equals the dock's actual width/height** (Windows AppBar + Linux strut):
  - The AppBar rect is taken from the dock window's **actual** OS rect (`GetWindowRect`, same coordinate space as `SHAppBarMessage`), after `setBounds`. Fallback: `screen.dipToScreenRect(getBounds())` — scale applied exactly once. No more re-deriving from display bounds × scaleFactor (wrong on secondary/mixed-DPI monitors).
  - `ABM_SETPOS` always gets exactly the window rect (shell QUERYPOS adjustments ignored); deferred re-assert re-measures the window and re-reserves.
  - Changing dock edge removes the old AppBar before registering the new one.
  - Post-SETPOS verification reads the real work area (`GetMonitorInfoW`, minus taskbar baseline). If the shell consistently reserves a scale-like multiple more than the window (DPI virtualization), the ratio is learned and the reservation corrected so the effective reserve equals the dock.
  - Single-instance lock: a second Market Overlay process (e.g. installed + portable) can no longer register a second AppBar that stacks the reservation.
  - Linux strut derived from the actual window rect, measured from the X root edges (correct for right/bottom on multi-monitor).
  - Debug log: `[dock] reserve=<px> window=<px> scale=<s>` and `[dock] verify reserve=<px> window=<px> …`.
- Tests: reserve == dock at 100/125/150/200% × 140/260/420 for all edges, shrink → reserve shrinks, fake-shell AppBar path (QUERYPOS inflation, slider, edge change, taskbar baseline, DPI-virtualization correction), mixed-DPI secondary monitor, Linux strut.

## 1.1.5 — 2026-09-28

### Fixes
- **Dock thickness no longer auto-grows after shrink** (drag handle or Settings slider):
  - Persist thickness → `setBounds` to the exact dock rect → register AppBar to that same rect.
  - After `ABM_QUERYPOS`, force the thickness axis back to the user size (`enforceAppBarUserThickness`); never apply an expanded shell rect.
  - Deferred ~150ms re-assert only if the OS drifted the window, and only to the **user** thickness (generation counter cancels stale larger re-asserts).
  - Serialize concurrent `applyDockFromSettings` so in-flight larger applies cannot overwrite a shrink.
  - Lower Electron minimum size while docked so thickness can reach 140px (was clamped by minWidth 280 / minHeight 200).
  - Skip `moved`/`resized` re-apply while a dock apply is in progress.
- Document Windows AppBar ordering in `docs/WINDOWS_APPBAR.md`; add stickiness regression tests.

## 1.1.4 — 2026-09-28

### Fixes
- **Windows missing `ffmpeg.dll` on launch** (“De code-uitvoering kan niet worden voortgezet omdat ffmpeg.dll niet is gevonden”):
  - Pack NSIS/portable app archives with `ELECTRON_BUILDER_7Z_FILTER=BCJ` so install-time Nsis7z reliably extracts PE files (`MarketOverlay.exe`, `ffmpeg.dll`, and other Chromium DLLs) instead of BCJ2 streams that some Nsis7z builds skip.
  - Set `win.executableName` to `MarketOverlay` (no spaces) while keeping display `productName` “Market Overlay”.
  - Add `afterPack` + `verify:win-dlls` gate that fails the Windows build if `ffmpeg.dll` (and sibling Electron DLLs) are missing from `release/win-unpacked/`.

## 1.1.3 — 2026-09-28

### Features
- **Resizable dock thickness**: Settings slider (140–720px) plus drag handle on the free/inner edge of a docked window. Persists `dockThickness` and re-applies Linux strut / Windows AppBar so the reserved work area tracks the new size.
- **Auto compact rows**: when docked strip is narrower than 260px (L/R width or T/B height), rows show **symbol + price only**; 260–339px is medium (symbol + price + change); ≥340px is full (name + change). Floating mode stays full density.

## 1.1.2 — 2026-09-28

### Fixes
- **Windows work-area reservation**: when docked with “Reserve screen space”, register a real AppBar via `SHAppBarMessage` (koffi) so maximized apps stop at the overlay edge. Restores cleanly on undock / quit; HWND destroy also drops the AppBar after a crash.
- Settings label/hint clarify that maximize stops at the overlay (Linux struts / Windows AppBar / macOS snap-only).

## 1.1.1

### Fixes
- Windows crash when crypto WebSocket closes while CONNECTING

## 1.1.0 — 2026-09-25

### Features
- **yahoo-finance2 primary + HTTP fallback** with CoinGecko crypto fallback and debug backend logging
- **Multi-region market calendars** (US, London, Euronext, Xetra, Tokyo, Hong Kong) with next-open labels
- **Optional Binance crypto WebSocket streaming** (setting `cryptoStreaming`, default on)
- **Custom brand icons** + shareable installers (AppImage/deb, NSIS/portable, dmg/zip configs)
- **Watchlist JSON/CSV import/export** (merge or replace) via Settings
- **Dock / snap + reserved work area**: Left/Right/Top/Bottom/Floating; Linux/X11 EWMH struts; Windows edge snap (+ AppBar best-effort); macOS snap-only

### Fixes / notes
- Unsigned builds by default — see `docs/SIGNING.md`
- macOS cannot reserve the system work area for third-party apps (documented honestly)

## 1.0.0
- Initial Electron + Vite + React overlay with Yahoo HTTP quotes, watchlists, alerts, tray
