/**
 * Currency helpers: Yahoo minor units (GBp pence, ZAc cents, ILA agorot) and
 * conversion with Yahoo FX quotes ("USDEUR=X" = price of 1 USD in EUR).
 */
import type { Quote } from './types';

const MINOR: Record<string, { code: string; factor: number }> = {
  GBp: { code: 'GBP', factor: 0.01 },
  GBX: { code: 'GBP', factor: 0.01 },
  ZAc: { code: 'ZAR', factor: 0.01 },
  ZAC: { code: 'ZAR', factor: 0.01 },
  ILA: { code: 'ILS', factor: 0.01 },
};

/** "GBp" → { code: 'GBP', factor: 0.01 }; others unchanged with factor 1. */
export function normalizeCurrency(cur: string | undefined): { code: string; factor: number } {
  const c = (cur || 'USD').trim();
  return MINOR[c] ?? { code: c.toUpperCase(), factor: 1 };
}

export function fxSymbol(from: string, to: string): string {
  return `${from}${to}=X`;
}

export function isFxSymbol(symbol: string): boolean {
  return /^[A-Z]{6}=X$/.test(symbol);
}

/** Rate to multiply an amount in `from` (major unit) by to get `to`. null = unknown. */
export function fxRate(quotes: Record<string, Quote | undefined>, from: string, to: string): number | null {
  if (from === to) return 1;
  const direct = quotes[fxSymbol(from, to)]?.price;
  if (direct && direct > 0) return direct;
  const inverse = quotes[fxSymbol(to, from)]?.price;
  if (inverse && inverse > 0) return 1 / inverse;
  return null;
}

/**
 * Convert an amount quoted in `currency` (may be a minor unit) to `target`.
 * target 'native' → only minor units are normalised. Returns null when the
 * rate isn't loaded yet.
 */
export function convertAmount(
  amount: number,
  currency: string | undefined,
  target: string,
  quotes: Record<string, Quote | undefined>
): { amount: number; currency: string } | null {
  const { code, factor } = normalizeCurrency(currency);
  const major = amount * factor;
  if (target === 'native' || target === code) return { amount: major, currency: code };
  const rate = fxRate(quotes, code, target);
  return rate == null ? null : { amount: major * rate, currency: target };
}

/** FX symbols to fetch so every currency in `currencies` can be shown in `target`. */
export function fxSymbolsNeeded(currencies: Iterable<string | undefined>, target: string): string[] {
  if (target === 'native') return [];
  const out = new Set<string>();
  for (const cur of currencies) {
    const { code } = normalizeCurrency(cur);
    if (code !== target) out.add(fxSymbol(code, target));
  }
  return [...out];
}
