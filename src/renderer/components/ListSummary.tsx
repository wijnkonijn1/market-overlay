import React, { useMemo } from 'react';
import { useAppStore } from '../store/appStore';
import { summarizeList, SORT_LABELS } from '../../shared/positions';
import type { WatchlistSort } from '../../shared/types';
import { formatMoney, signedPct } from '../utils/display';

/**
 * Bar under the tabs: how many tickers are up/down, the average day change,
 * a sort menu and, when positions are entered, total value and P/L (one line
 * per currency unless a display currency is set).
 */
export function ListSummary() {
  const active = useAppStore((s) => s.activeWatchlist());
  const quotes = useAppStore((s) => s.quotes);
  const target = useAppStore((s) => s.settings.displayCurrency);
  const setSort = useAppStore((s) => s.setWatchlistSort);

  const sum = useMemo(
    () => (active ? summarizeList(active.tickers, quotes, target) : null),
    [active, quotes, target]
  );
  if (!active || !sum || !active.tickers.length) return null;

  return (
    <div className="list-summary no-drag">
      <div className="sum-line">
        <span className="up" title="Tickers up today">▲{sum.up}</span>
        <span className="down" title="Tickers down today">▼{sum.down}</span>
        {sum.avgChangePercent != null && (
          <span className={sum.avgChangePercent >= 0 ? 'up' : 'down'} title="Average day change of this list">
            avg {signedPct(sum.avgChangePercent)}
          </span>
        )}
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
      </div>
      {sum.totals.map((c) => (
        <div className="sum-line sum-totals" key={c.currency} title={`${c.positions} position(s) in ${c.currency}`}>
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
