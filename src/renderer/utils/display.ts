import type { DisplayCurrency, Quote, TickerItem } from '../../shared/types';
import { convertAmount, normalizeCurrency } from '../../shared/fx';
import { formatPriceWith, resolveDecimals } from '../../shared/priceFormat';

export interface DisplayValues {
  price: number;
  change: number;
  changePercent: number;
  currency: string;
  /** Converted from another currency (shown in the tooltip). */
  convertedFrom?: string;
  extPrice?: number;
  extChange?: number;
  basePrice?: number;
}

/**
 * Quote values in the display currency. 'native' only turns minor units into
 * major ones (GBp 1234 → £12.34). Falls back to native while an exchange rate
 * isn't loaded yet.
 */
export function displayValues(
  q: Quote,
  target: DisplayCurrency,
  quotes: Record<string, Quote | undefined>
): DisplayValues {
  const conv = (n: number) => convertAmount(n, q.currency, target, quotes);
  let p = conv(q.price);
  let mode: DisplayCurrency = target;
  if (!p) {
    mode = 'native';
    p = convertAmount(q.price, q.currency, 'native', quotes)!;
  }
  const c = (n: number) => convertAmount(n, q.currency, mode, quotes)!.amount;
  const native = normalizeCurrency(q.currency).code;
  return {
    price: p.amount,
    change: c(q.change),
    changePercent: q.changePercent,
    currency: p.currency,
    convertedFrom: p.currency !== native ? native : undefined,
    extPrice: q.extended ? c(q.extended.price) : undefined,
    extChange: q.extended ? c(q.extended.change) : undefined,
    basePrice: q.extended ? c(q.extended.basePrice) : undefined,
  };
}

/** Money amount (positions, totals): 2 decimals, signed when asked. */
export function formatMoney(n: number, currency: string, signed = false): string {
  const s = formatPriceWith(Math.abs(n), currency, { min: 2, max: 2 });
  if (!signed) return n < 0 ? `-${s}` : s;
  return `${n > 0 ? '+' : n < 0 ? '−' : ''}${s}`;
}

/** Price formatted with the ticker's decimals setting. */
export function formatDisplayPrice(t: { symbol: string; type?: TickerItem['type']; decimals?: number }, n: number, currency: string): string {
  return formatPriceWith(n, currency, resolveDecimals(t.symbol, t.type, n, t.decimals));
}

export function signedPct(p: number | undefined | null): string {
  if (p == null || !Number.isFinite(p)) return '—';
  return `${p > 0 ? '+' : ''}${p.toFixed(2)}%`;
}
