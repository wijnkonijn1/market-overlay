/**
 * Finnhub quotes (https://finnhub.io, free API key, 60 calls/min).
 * Free plan: US stocks/ETFs only, no candles. The router sends everything else
 * (European suffixes, indices, forex, crypto, search, charts) to Yahoo.
 */
import type { Quote, MarketState } from '../../shared/types';
import { isCryptoSymbol, normalizeSymbol } from '../../shared/cryptoMap';
import { getMarketStateForSymbol, enrichQuoteWithNextOpen, CALENDARS, getZonedParts } from './marketHours';

const BASE = 'https://finnhub.io/api/v1';

export class FinnhubError extends Error {
  constructor(message: string, readonly status?: number) {
    super(message);
    this.name = 'FinnhubError';
  }
}

/** Symbols the Finnhub free plan serves: plain US tickers (AAPL, BRK.B). */
export function isFinnhubSymbol(symbol: string): boolean {
  const s = normalizeSymbol(symbol).toUpperCase();
  if (isCryptoSymbol(s)) return false;
  if (s.startsWith('^') || s.includes('=')) return false;
  // Yahoo exchange suffixes (.AS, .BR, .DE, .L, .PA, .T …) are not US.
  // Share classes like BRK.B / BF.B have a single-letter suffix A/B/C.
  const dot = s.lastIndexOf('.');
  if (dot >= 0) return /^[A-Z]{1,5}\.[A-C]$/.test(s);
  return /^[A-Z][A-Z0-9-]{0,9}$/.test(s);
}

/** Yahoo writes share classes as BRK-B, Finnhub as BRK.B. */
export function toFinnhubSymbol(symbol: string): string {
  return normalizeSymbol(symbol).toUpperCase().replace(/^([A-Z]{1,5})-([A-C])$/, '$1.$2');
}

/** Map a Finnhub /quote response. c=0 & t=0 means "unknown symbol". */
export function mapFinnhubQuote(symbol: string, r: any, now = new Date()): Quote | null {
  if (!r || typeof r !== 'object') return null;
  const price = Number(r.c);
  if (!Number.isFinite(price) || price <= 0 || !r.t) return null;
  const prev = Number(r.pc);
  const num = (v: unknown) => (v == null || v === '' || !Number.isFinite(Number(v)) ? null : Number(v));
  const change = num(r.d) ?? (prev ? price - prev : 0);
  const changePercent = num(r.dp) ?? (prev ? (change / prev) * 100 : 0);
  const marketState: MarketState = getMarketStateForSymbol(symbol, 'NMS', null, now);
  const tradeMs = Number(r.t) * 1000;
  const quote: Quote = {
    symbol,
    // Finnhub /quote has no name; leave it empty so the list keeps the
    // company name it got when the ticker was added.
    price,
    change,
    changePercent,
    currency: 'USD',
    previousClose: Number.isFinite(prev) && prev > 0 ? prev : undefined,
    dayHigh: Number(r.h) > 0 ? Number(r.h) : undefined,
    dayLow: Number(r.l) > 0 ? Number(r.l) : undefined,
    marketState,
    delayed: false,
    timestamp: tradeMs || now.getTime(),
    type: 'stock',
    exchange: 'US',
    source: 'finnhub',
  };
  // A trade during today's pre-market: its move vs. the previous close is the
  // pre-market move, same as the Yahoo providers show.
  if (marketState === 'PRE' && tradeMs && isTodayPreMarket(tradeMs, now) && quote.previousClose) {
    quote.extended = {
      session: 'PRE',
      price,
      change,
      changePercent,
      time: tradeMs,
      basePrice: quote.previousClose,
    };
  }
  return quote;
}

function isTodayPreMarket(tradeMs: number, now: Date): boolean {
  const cal = CALENDARS.US;
  const t = getZonedParts(new Date(tradeMs), cal.timeZone);
  const n = getZonedParts(now, cal.timeZone);
  if (t.year !== n.year || t.month !== n.month || t.day !== n.day) return false;
  const mins = t.hour * 60 + t.minute;
  const pre = cal.sessions.find((s) => s.state === 'PRE');
  return !!pre && mins >= pre.start && mins < pre.end;
}

export class FinnhubProvider {
  readonly name = 'finnhub';
  private apiKey = '';
  /** Pause after a 429 so we don't burn the per-minute budget. */
  private blockedUntil = 0;

  setApiKey(key: string): void {
    this.apiKey = (key || '').trim();
  }

  hasKey(): boolean {
    return this.apiKey.length > 0;
  }

  private async get(path: string): Promise<any> {
    if (!this.apiKey) throw new FinnhubError('No Finnhub API key set', 401);
    if (Date.now() < this.blockedUntil) throw new FinnhubError('Finnhub rate limit, pausing', 429);
    const sep = path.includes('?') ? '&' : '?';
    const res = await fetch(`${BASE}${path}${sep}token=${encodeURIComponent(this.apiKey)}`, {
      headers: { Accept: 'application/json' },
      signal: AbortSignal.timeout(10_000),
    });
    if (res.status === 429) {
      this.blockedUntil = Date.now() + 60_000;
      throw new FinnhubError('Finnhub rate limit (60/min) reached', 429);
    }
    if (res.status === 401 || res.status === 403) {
      throw new FinnhubError(res.status === 401 ? 'Invalid Finnhub API key' : 'Not available on this Finnhub plan', res.status);
    }
    if (!res.ok) throw new FinnhubError(`Finnhub HTTP ${res.status}`, res.status);
    return res.json();
  }

  async getQuote(symbol: string): Promise<Quote | null> {
    const sym = normalizeSymbol(symbol);
    const r = await this.get(`/quote?symbol=${encodeURIComponent(toFinnhubSymbol(sym))}`);
    const q = mapFinnhubQuote(sym, r);
    return q ? enrichQuoteWithNextOpen(q) : null;
  }

  /**
   * Quotes for Finnhub-capable symbols, 4 at a time. Returns what succeeded plus
   * the symbols that failed (the router fetches those from Yahoo).
   */
  async getQuotes(symbols: string[]): Promise<{ quotes: Quote[]; failed: string[]; error?: FinnhubError }> {
    const quotes: Quote[] = [];
    const failed: string[] = [];
    let error: FinnhubError | undefined;
    for (let i = 0; i < symbols.length; i += 4) {
      const chunk = symbols.slice(i, i + 4);
      const res = await Promise.all(
        chunk.map(async (s) => {
          try {
            return await this.getQuote(s);
          } catch (e) {
            if (e instanceof FinnhubError) error = e;
            return null;
          }
        })
      );
      res.forEach((q, j) => (q ? quotes.push(q) : failed.push(chunk[j])));
      // Auth / rate-limit problems hit every symbol: stop and fall back.
      if (error && (error.status === 401 || error.status === 429)) {
        failed.push(...symbols.slice(i + 4));
        break;
      }
    }
    return { quotes, failed, error };
  }
}
