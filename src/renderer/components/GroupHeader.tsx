import React, { useMemo } from 'react';
import type { DisplayCurrency, Quote, Watchlist } from '../../shared/types';
import { summarizeList } from '../../shared/positions';
import { formatMoney, signedPct } from '../utils/display';

/**
 * Header of one list inside the All tab: click to collapse/expand, double-click
 * to open the list in its own tab. Shows ticker count, average day change and,
 * with positions, the list's value and today's P/L.
 */
export function GroupHeader({
  list,
  quotes,
  target,
  collapsed,
  compact,
  dropActive,
  onToggle,
  onOpen,
  dropHandlers,
}: {
  list: Watchlist;
  quotes: Record<string, Quote | undefined>;
  target: DisplayCurrency;
  collapsed: boolean;
  /** Narrow dock: name + count only. */
  compact: boolean;
  dropActive: boolean;
  onToggle: () => void;
  onOpen: () => void;
  dropHandlers: Pick<React.HTMLAttributes<HTMLDivElement>, 'onDragOver' | 'onDragLeave' | 'onDrop'>;
}) {
  const sum = useMemo(() => summarizeList(list.tickers, quotes, target), [list.tickers, quotes, target]);
  const main = sum.totals[0];
  return (
    <div
      className={`group-header no-drag${collapsed ? ' collapsed' : ''}${dropActive ? ' drop' : ''}`}
      role="button"
      tabIndex={0}
      aria-expanded={!collapsed}
      title={`${list.name}: click to ${collapsed ? 'expand' : 'collapse'}, double-click to open this list${
        sum.totals.length > 1 ? `\n${sum.totals.map((c) => `${formatMoney(c.value, c.currency)} (${signedPct(c.dayPLPct)})`).join(' · ')}` : ''
      }`}
      onClick={onToggle}
      onDoubleClick={onOpen}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          onToggle();
        }
      }}
      {...dropHandlers}
    >
      <span className="group-chevron" aria-hidden="true">{collapsed ? '▸' : '▾'}</span>
      <span className="group-name">{list.name}</span>
      <span className="group-count">{list.tickers.length}</span>
      {!compact && sum.avgChangePercent != null && (
        <span className={`group-avg ${sum.avgChangePercent >= 0 ? 'up' : 'down'}`} title="Average day change">
          {signedPct(sum.avgChangePercent)}
        </span>
      )}
      {!compact && main && (
        <span className="group-total" title="Position value and today's P/L">
          {formatMoney(main.value, main.currency)}{' '}
          <span className={main.dayPL >= 0 ? 'up' : 'down'}>{formatMoney(main.dayPL, main.currency, true)}</span>
          {sum.totals.length > 1 ? ' …' : ''}
        </span>
      )}
    </div>
  );
}
