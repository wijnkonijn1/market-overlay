import React, { useMemo } from 'react';
import { useAppStore } from '../store/appStore';
import { summarizeList, SORT_LABELS } from '../../shared/positions';
import type { TickerItem, WatchlistSort } from '../../shared/types';
import { isAllView } from '../../shared/watchlistOps';
import { formatMoney, signedPct } from '../utils/display';

/**
 * Bar under the tabs: how many tickers are up/down, the average day change,
 * a sort menu and, when positions are entered, total value and P/L (one line
 * per currency unless a display currency is set).
 * In the All tab: totals over every list (each list's positions count once),
 * up/down over unique tickers, and collapse/expand all instead of sorting.
 */
export function ListSummary() {
  const watchlists = useAppStore((s) => s.watchlists);
  const activeId = useAppStore((s) => s.activeWatchlistId);
  const quotes = useAppStore((s) => s.quotes);
  const target = useAppStore((s) => s.settings.displayCurrency);
  const collapsedGroups = useAppStore((s) => s.settings.collapsedGroups);
  const updateSettings = useAppStore((s) => s.updateSettings);
  const setSort = useAppStore((s) => s.setWatchlistSort);
  const all = isAllView(activeId);
  const active = all ? undefined : watchlists.find((w) => w.id === activeId);

  const sum = useMemo(() => {
    if (!all) return active ? summarizeList(active.tickers, quotes, target) : null;
    const entries = watchlists.flatMap((w) => w.tickers);
    const unique = new Map<string, TickerItem>();
    for (const t of entries) if (!unique.has(t.symbol)) unique.set(t.symbol, t);
    const counts = summarizeList([...unique.values()], quotes, target);
    const totals = summarizeList(entries, quotes, target).totals;
    return { ...counts, totals };
  }, [all, active, watchlists, quotes, target]);

  if (!sum || !sum.count) return null;
  const allCollapsed = all && watchlists.every((w) => (collapsedGroups ?? []).includes(w.id));

  return (
    <div className="list-summary no-drag">
      <div className="sum-line">
        <span className="up" title="Tickers up today">▲{sum.up}</span>
        <span className="down" title="Tickers down today">▼{sum.down}</span>
        {sum.avgChangePercent != null && (
          <span className={sum.avgChangePercent >= 0 ? 'up' : 'down'} title={all ? 'Average day change of all tickers' : 'Average day change of this list'}>
            avg {signedPct(sum.avgChangePercent)}
          </span>
        )}
        {all ? (
          <button
            type="button"
            className="sort-select"
            title="Collapse or expand every list"
            onClick={() => updateSettings({ collapsedGroups: allCollapsed ? [] : watchlists.map((w) => w.id) })}
          >
            {allCollapsed ? 'Expand all' : 'Collapse all'}
          </button>
        ) : (
          active && (
            <select
              className="sort-select"
              aria-label="Sort list"
              title="Sort this list"
              value={active.sort ?? 'manual'}
              onChange={(e) => setSort(active.id, e.target.value as WatchlistSort)}
            >
              {(Object.keys(SORT_LABELS) as WatchlistSort[]).map((k) => (
                <option key={k} value={k}>{SORT_LABELS[k]}</option>
              ))}
            </select>
          )
        )}
      </div>
      {sum.totals.map((c) => (
        <div className="sum-line sum-totals" key={c.currency} title={`${c.positions} position(s) in ${c.currency}${all ? ' across all lists' : ''}`}>
          <span className="sum-value">{formatMoney(c.value, c.currency)}</span>
          <span className={c.dayPL >= 0 ? 'up' : 'down'} title="Today">
            today {formatMoney(c.dayPL, c.currency, true)} ({signedPct(c.dayPLPct)})
          </span>
          {c.cost > 0 && (
            <span className={c.totalPL >= 0 ? 'up' : 'down'} title="Since purchase (positions with a cost price)">
              total {formatMoney(c.totalPL, c.currency, true)} ({signedPct(c.totalPLPct)})
            </span>
          )}
        </div>
      ))}
    </div>
  );
}
