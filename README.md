# Market Overlay v2.0.0

Desktop always-on-top market data overlay for stocks, ETFs, indices, and crypto.

## Stack
Electron 45 · Vite · React · TypeScript · Zustand · electron-store · yahoo-finance2 v4 · Vitest · electron-builder 26

## Quick start
```bash
cd /workspace/market-overlay
npm install
npm run icons          # generate brand PNGs + ICO
npm run dev            # Vite + Electron
npm test
npm run build
npm run dist:linux     # → release/ AppImage + deb (+ dir fallback)
npm run dist:win       # → release/ NSIS Setup + Portable (verifies ffmpeg.dll)
```

## v1.1 highlights
1. **yahoo-finance2 → HTTP → CoinGecko** provider stack  
2. **Multi-region calendars** + next open when closed  
3. **Live crypto streaming** (Binance public WS; toggle in Settings)  
4. **Brand icons + installers** for Linux/Windows/macOS  
5. **Watchlist JSON/CSV import/export**  
6. **Dock / snap** with optional work-area reservation (platform-dependent)
7. **Decimals per ticker** (right-click a row or the detail view): Auto (forex 4, stocks 2, small prices up to 6) or 0–8; kept in JSON/CSV export (`decimals` column)
8. **Dock row density**: <150px ticker + price · 150–299px + % change · ≥300px full (absolute change + name)

## v1.2 – v1.4 highlights
1. **Pre-market & after-hours** prices for US stocks (PRE / AH tags)
2. **Multiple watchlists**: tabs, rename, reorder, move/copy tickers, drag & drop, Ctrl+1…9
3. **Data source switch** (Settings → Data source): Automatic (Yahoo), Yahoo library, Yahoo direct HTTP, or **Finnhub** with your own free API key (US stocks; everything else via Yahoo). "Test connection" checks it.
4. **Price alerts** with Windows notifications (price or day-% above/below, once or repeating), checked for all lists
5. **Positions**: quantity + average cost per ticker → value, today's P/L and total P/L; list totals per currency
6. **Display currency**: Native, EUR, USD or GBP (Yahoo FX rates); pence (GBp) shown as pounds
7. **Sorting** per list (day change, ticker, position value) and a summary bar (▲/▼, average change)
8. **Mini charts** per row (1D includes pre-market/after-hours) and a larger chart in the detail view
9. **Exchange holidays & early closes** (NYSE/Nasdaq, Euronext, Xetra, LSE; Tokyo/HK year-end)
10. **Smart refresh**: every 5 min while all markets are closed, normal speed from the next session
11. **Auto-update** from GitHub releases (installed Setup version)
12. **All tab** (v1.5): every list on one tab, grouped per list with collapsible headers and totals
13. **Drag-to-dock** (v2.0): drag a docked bar by its title bar to another screen edge, or to the middle to float (Esc cancels)

## Releases
Publishing a GitHub release runs `.github/workflows/release.yml`: tests, Windows build, and uploads
`MarketOverlay-<version>-x64-Setup.exe`, `…-Portable.exe`, the `.blockmap` and `latest.yml` to the release.
`latest.yml` is what the in-app updater reads, so keep it with every release. Bump `version` in
`package.json` before tagging; the tag should be `v<version>`.

## Dock / work-area reservation (honest per-OS)

| OS | Edge snap | Reserve work area |
|----|-----------|-------------------|
| **Linux/X11** | Yes | Yes — EWMH `_NET_WM_STRUT` / `_NET_WM_STRUT_PARTIAL` via `xprop` when “Reserve screen space” is on |
| **Linux/Wayland** | Best-effort snap | Struts often unavailable (compositor-dependent) |
| **Windows** | Yes | Yes — `SHAppBarMessage` AppBar via koffi when “Reserve screen space” is on (restored on undock/quit) |
| **macOS** | Yes | **Not available** to third-party apps — Settings still offer the toggle but reservation is a no-op |

Dock thickness (Settings slider or drag the inner edge) is 140–720px. Default 210px. Below 200px the strip auto-compacts to ticker + price only; 200–299px adds change; 300px+ full rows. Work-area reservation always equals the dock thickness.

## Sharing builds
- **Linux:** run the AppImage or install the `.deb` from `release/`  
- **Windows / macOS:** unsigned artifacts for testing; signed release needs certs — see `docs/SIGNING.md`

## Keyboard
| Shortcut | Action |
|----------|--------|
| Ctrl+K | Add ticker |
| Ctrl+W | Close panel / hide |
| Ctrl+R | Refresh |
| Ctrl+, | Settings |
| Esc | Close popup |
| Ctrl+Shift+K | Global show + add |
| Ctrl+0 | All tab (every list, grouped) |
| Ctrl+1…9 | Open watchlist 1…9 |
| Ctrl+Tab / Ctrl+Shift+Tab | Next / previous watchlist |

## License
MIT
