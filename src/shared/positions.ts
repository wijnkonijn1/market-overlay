/**
 * Positions (quantity + average cost per ticker), list summaries and sorting.
 * Amounts are in the ticker's own currency unless a display currency is set,
 * in which case they are converted with Yahoo FX quotes.
 */
import type { DisplayCurrency, Quote, TickerItem, WatchlistSort } from './types';
import { convertAmount, normalizeCurrency } from './fx';

export interface Position {
  currency: string;
  quantity: number;
  value: number;
  /** Today's P/L: quantity × day change. */
  dayPL: number;
  cost?: number;
  totalPL?: number;
  totalPLPct?: number;
}

export function hasPosition(t: TickerItem): boolean {
  return t.quantity != null && Number.isFinite(t.quantity) && t.quantity !== 0;
}

/** Position for one ticker, in `target` currency (or its own when 'native'). null if no quote/rate. */
export function positionFor(
  t: TickerItem,
  q: Quote | undefined,
  target: DisplayCurrency,
  quotes: Record<string, Quote | undefined>
): Position | null {
  if (!q || !hasPosition(t)) return null;
  const qty = Number(t.quantity);
  const value = convertAmount(q.price * qty, q.currency, target, quotes);
  const day = convertAmount(q.change * qty, q.currency, target, quotes);
  if (!value || !day) return null;
  const pos: Position = { currency: value.currency, quantity: qty, value: value.amount, dayPL: day.amount };
  if (t.costPrice != null && Number.isFinite(t.costPrice) && t.costPrice > 0) {
    const cost = convertAmount(t.costPrice * qty, q.currency, target, quotes);
    if (cost) {
      pos.cost = cost.amount;
      pos.totalPL = value.amount - cost.amount;
      pos.totalPLPct = cost.amount ? (pos.totalPL / Math.abs(cost.amount)) * 100 : undefined;
    }
  }
  return pos;
}

export interface CurrencyTotal {
  currency: string;
  value: number;
  dayPL: number;
  /** Day P/L as % of yesterday's value. */
  dayPLPct: number;
  cost: number;
  /** P/L on the positions that have a cost price. */
  totalPL: number;
  totalPLPct?: number;
  positions: number;
}

export interface ListSummary {
  count: number;
  up: number;
  down: number;
  avgChangePercent: number | null;
  /** One entry per currency (a single entry when a display currency is set). */
  totals: CurrencyTotal[];
}

export function summarizeList(
  tickers: TickerItem[],
  quotes: Record<string, Quote | undefined>,
  target: DisplayCurrency
): ListSummary {
  let up = 0;
  let down = 0;
  let pctSum = 0;
  let pctN = 0;
  const byCur = new Map<string, CurrencyTotal & { costBase: number }>();
  for (const t of tickers) {
    const q = quotes[t.symbol];
    if (!q) continue;
    if (Number.isFinite(q.changePercent)) {
      pctSum += q.changePercent;
      pctN++;
      if (q.changePercent > 0) up++;
      else if (q.changePercent < 0) down++;
    }
    const p = positionFor(t, q, target, quotes);
    if (!p) continue;
    const cur =
      byCur.get(p.currency) ??
      { currency: p.currency, value: 0, dayPL: 0, dayPLPct: 0, cost: 0, totalPL: 0, positions: 0, costBase: 0 };
    cur.value += p.value;
    cur.dayPL += p.dayPL;
    cur.positions++;
    if (p.cost != null && p.totalPL != null) {
      cur.cost += p.cost;
      cur.totalPL += p.totalPL;
      cur.costBase += Math.abs(p.cost);
    }
    byCur.set(p.currency, cur);
  }
  const totals = [...byCur.values()]
    .map(({ costBase, ...c }) => {
      const prevValue = c.value - c.dayPL;
      return {
        ...c,
        dayPLPct: prevValue ? (c.dayPL / Math.abs(prevValue)) * 100 : 0,
        totalPLPct: costBase ? (c.totalPL / costBase) * 100 : undefined,
      };
    })
    .sort((a, b) => b.value - a.value);
  return { count: tickers.length, up, down, avgChangePercent: pctN ? pctSum / pctN : null, totals };
}

export const SORT_LABELS: Record<WatchlistSort, string> = {
  manual: 'Manual (drag)',
  'change-desc': 'Day change ↓',
  'change-asc': 'Day change ↑',
  symbol: 'Ticker A–Z',
  'value-desc': 'Position value ↓',
};

/**
 * Sorted copy for display. Tickers without a quote go last; 'value-desc'
 * compares values in a common currency only when `target` is set, otherwise
 * in each ticker's own (normalised) currency amount.
 */
export function sortTickers(
  tickers: TickerItem[],
  quotes: Record<string, Quote | undefined>,
  sort: WatchlistSort | undefined,
  target: DisplayCurrency = 'native'
): TickerItem[] {
  if (!sort || sort === 'manual') return tickers;
  const indexed = tickers.map((t, i) => ({ t, i }));
  const val = (t: TickerItem): number | null => {
    const q = quotes[t.symbol];
    if (!q) return null;
    switch (sort) {
      case 'change-desc':
      case 'change-asc':
        return Number.isFinite(q.changePercent) ? q.changePercent : null;
      case 'value-desc': {
        if (!hasPosition(t)) return null;
        const p = positionFor(t, q, target, quotes);
        if (p) return p.value;
        const { factor } = normalizeCurrency(q.currency);
        return q.price * factor * Number(t.quantity);
      }
      default:
        return null;
    }
  };
  indexed.sort((a, b) => {
    if (sort === 'symbol') return a.t.displaySymbol.localeCompare(b.t.displaySymbol) || a.i - b.i;
    const va = val(a.t);
    const vb = val(b.t);
    if (va == null && vb == null) return a.i - b.i;
    if (va == null) return 1;
    if (vb == null) return -1;
    return (sort === 'change-asc' ? va - vb : vb - va) || a.i - b.i;
  });
  return indexed.map((x) => x.t);
}
