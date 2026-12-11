import React from 'react';
import type { Quote, TickerItem, DisplayCurrency, SparklineData } from '../../shared/types';
import { formatChangeWith, resolveDecimals } from '../../shared/priceFormat';
import { formatPercentChange } from '../utils/format';
import { displayValues, formatDisplayPrice, formatMoney, signedPct } from '../utils/display';
import { positionFor } from '../../shared/positions';
import { Sparkline } from './Sparkline';

export const ROW_HINT =
  'Drag to reorder, or onto a tab to move (Ctrl = copy)\nRight-click: alert / position / decimals / move / copy / remove';

export interface RowDensity {
  density: 'compact' | 'medium' | 'full';
  showChange: boolean;
  percentOnly: boolean;
  showName: boolean;
  showSpark: boolean;
}

export function rowDensity(density: 'compact' | 'medium' | 'full', layout: string, showCharts: boolean): RowDensity {
  // compact (<150): symbol + price; medium (150–299): + % change only;
  // full (≥300): + absolute change and name (unless layout=compact)
  const showChange = density !== 'compact';
  const percentOnly = density === 'medium';
  const showName = density === 'full' && layout !== 'compact';
  return { density, showChange, percentOnly, showName, showSpark: density === 'full' && showCharts };
}

export function BellIcon({ size = 9 }: { size?: number }) {
  return (
    <svg className="alert-bell" width={size} height={Math.round(size * 1.1)} viewBox="0 0 9 10" aria-label="Active alert">
      <path d="M4.5 0.5c-1.7 0-3 1.3-3 3v2.2L0.6 7.2h7.8L7.5 5.7V3.5c0-1.7-1.3-3-3-3z M3.3 8.2a1.2 1.2 0 0 0 2.4 0z" fill="currentColor" />
    </svg>
  );
}

export interface TickerRowProps {
  t: TickerItem;
  q?: Quote;
  quotes: Record<string, Quote | undefined>;
  target: DisplayCurrency;
  d: RowDensity;
  spark?: SparklineData;
  hasAlert: boolean;
  draggable: boolean;
  className: string;
  onSelect: () => void;
  onContextMenu: (e: React.MouseEvent) => void;
  dragHandlers: Pick<React.HTMLAttributes<HTMLDivElement>, 'onDragStart' | 'onDragEnd' | 'onDragOver' | 'onDrop'>;
}

export function TickerRow({ t, q, quotes, target, d, spark, hasAlert, draggable, className, onSelect, onContextMenu, dragHandlers }: TickerRowProps) {
  const v = q ? displayValues(q, target, quotes) : null;
  const up = (q?.change ?? 0) >= 0;
  const ext = q?.extended;
  const spec = v ? resolveDecimals(t.symbol, t.type, v.price, t.decimals) : null;
  const pos = d.showName ? positionFor(t, q, target, quotes) : null;

  const tips: string[] = [];
  if (q && v && ext && v.extPrice != null && v.basePrice != null) {
    const at = ext.time ? ` (${new Date(ext.time).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })})` : '';
    tips.push(
      `${ext.session === 'PRE' ? 'Pre-market' : 'After hours'}${at}: ${formatDisplayPrice(t, v.extPrice, v.currency)} ${signedPct(ext.changePercent)} · close ${formatDisplayPrice(t, v.basePrice, v.currency)}`
    );
  }
  if (v?.convertedFrom && q) tips.push(`Converted from ${v.convertedFrom}: ${formatDisplayPrice(t, q.price, q.currency)}`);
  if (d.percentOnly && v && spec) tips.push(formatChangeWith(v.change, v.changePercent, spec));
  if (hasAlert) tips.push('Has an active alert');
  tips.push(draggable ? ROW_HINT : ROW_HINT.replace('Drag to reorder, or onto', 'Sorted list: drag onto'));

  return (
    <div
      className={`${className}${d.showSpark ? ' has-spark' : ''}`}
      draggable
      data-sortable={draggable ? 'true' : 'false'}
      {...dragHandlers}
      onClick={onSelect}
      title={tips.join('\n')}
      onContextMenu={onContextMenu}
    >
      <div className="sym-block">
        <div className="sym-line">
          <div className="sym">{t.displaySymbol}</div>
          {ext && <span className={`ext-tag ${ext.session.toLowerCase()}`}>{ext.session === 'PRE' ? 'PRE' : 'AH'}</span>}
          {hasAlert && <BellIcon />}
        </div>
        {d.showName && <div className="name">{q?.name || t.name || t.symbol}</div>}
        {d.showName && ext?.session === 'POST' && v?.extPrice != null && (
          <div className={`ext-line ${ext.change >= 0 ? 'up' : 'down'}`}>
            After hours {formatDisplayPrice(t, v.extPrice, v.currency)} {formatPercentChange(ext.changePercent)}
          </div>
        )}
        {pos && (
          <div className="pos-line" title={`${pos.quantity} × · value ${formatMoney(pos.value, pos.currency)}`}>
            {formatMoney(pos.value, pos.currency)}
            <span className={pos.dayPL >= 0 ? 'up' : 'down'}> {formatMoney(pos.dayPL, pos.currency, true)}</span>
            {pos.totalPL != null && (
              <span className={pos.totalPL >= 0 ? 'up' : 'down'}>
                {' '}· {signedPct(pos.totalPLPct)}
              </span>
            )}
          </div>
        )}
      </div>
      {d.showSpark && (
        <Sparkline data={spark} baseline={spark?.timeframe === '1D' ? q?.extended?.basePrice ?? q?.previousClose : undefined} />
      )}
      <div className="price">{v ? formatDisplayPrice(t, v.price, v.currency) : '—'}</div>
      {d.showChange && (
        <div className={`chg ${up ? 'up' : 'down'}`}>
          {v && spec && q
            ? d.percentOnly
              ? formatPercentChange(q.changePercent)
              : formatChangeWith(v.change, v.changePercent, spec)
            : '—'}
        </div>
      )}
    </div>
  );
}
