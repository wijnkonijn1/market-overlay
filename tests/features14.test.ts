import { describe, it, expect, vi } from 'vitest';
import type { Alert, Quote, TickerItem } from '../src/shared/types';
import { evaluateAlerts, newAlert, describeAlert } from '../src/shared/alerts';
import { convertAmount, fxRate, fxSymbolsNeeded, normalizeCurrency } from '../src/shared/fx';
import { positionFor, summarizeList, sortTickers } from '../src/shared/positions';
import { nextRefreshDelay, SLOW_REFRESH_MS } from '../src/shared/refreshPlan';
import { isFinnhubSymbol, toFinnhubSymbol, mapFinnhubQuote } from '../src/main/market/FinnhubProvider';
import { ProviderRouter } from '../src/main/market/ProviderRouter';
import type { MarketDataProvider } from '../src/main/market/types';

const q = (symbol: string, price: number, extra: Partial<Quote> = {}): Quote => ({
  symbol, price, change: 0, changePercent: 0, currency: 'USD', marketState: 'REGULAR',
  delayed: true, timestamp: 0, type: 'stock', ...extra,
});
const t = (symbol: string, extra: Partial<TickerItem> = {}): TickerItem => ({ symbol, displaySymbol: symbol, type: 'stock', ...extra });

describe('alerts', () => {
  const base: Alert = { id: 'a', symbol: 'AAPL', condition: 'price_above', threshold: 200, enabled: true, triggered: false };
  it('one-shot fires once on crossing and switches off', () => {
    const r1 = evaluateAlerts([base], { AAPL: q('AAPL', 199) });
    expect(r1.fired).toHaveLength(0);
    const r2 = evaluateAlerts(r1.alerts, { AAPL: q('AAPL', 201) }, 123);
    expect(r2.fired).toHaveLength(1);
    expect(r2.alerts[0]).toMatchObject({ enabled: false, triggered: true, lastFiredAt: 123 });
    expect(evaluateAlerts(r2.alerts, { AAPL: q('AAPL', 205) }).fired).toHaveLength(0);
  });
  it('repeat re-arms only after the condition clears', () => {
    const a = { ...base, repeat: true };
    const r1 = evaluateAlerts([a], { AAPL: q('AAPL', 201) });
    expect(r1.fired).toHaveLength(1);
    expect(evaluateAlerts(r1.alerts, { AAPL: q('AAPL', 202) }).fired).toHaveLength(0); // still above: no spam
    const cleared = evaluateAlerts(r1.alerts, { AAPL: q('AAPL', 195) }).alerts;
    expect(cleared[0].triggered).toBe(false);
    expect(evaluateAlerts(cleared, { AAPL: q('AAPL', 201) }).fired).toHaveLength(1);
  });
  it('percent alerts use the day change', () => {
    const a: Alert = { ...base, condition: 'pct_below', threshold: -3 };
    expect(evaluateAlerts([a], { AAPL: q('AAPL', 100, { changePercent: -2.9 }) }).fired).toHaveLength(0);
    expect(evaluateAlerts([a], { AAPL: q('AAPL', 100, { changePercent: -3.1 }) }).fired).toHaveLength(1);
  });
  it('a new alert whose condition is already true waits for the next crossing', () => {
    const a = newAlert({ symbol: 'AAPL', condition: 'price_above', threshold: 150 }, q('AAPL', 200), 'x');
    expect(a.triggered).toBe(true);
    expect(evaluateAlerts([a], { AAPL: q('AAPL', 210) }).fired).toHaveLength(0);
  });
  it('describes alerts', () => {
    expect(describeAlert({ symbol: 'AAPL', condition: 'pct_below', threshold: -3 })).toBe('AAPL day change ≤ -3%');
    expect(describeAlert({ symbol: 'AAPL', condition: 'price_above', threshold: 250 })).toBe('AAPL ≥ 250');
  });
});

describe('fx', () => {
  const quotes = { 'USDEUR=X': q('USDEUR=X', 0.9), 'EURGBP=X': q('EURGBP=X', 0.85) };
  it('minor units', () => {
    expect(normalizeCurrency('GBp')).toEqual({ code: 'GBP', factor: 0.01 });
    expect(convertAmount(1234, 'GBp', 'native', {})).toEqual({ amount: 12.34, currency: 'GBP' });
  });
  it('direct and inverse rates', () => {
    expect(fxRate(quotes, 'USD', 'EUR')).toBe(0.9);
    expect(fxRate(quotes, 'GBP', 'EUR')).toBeCloseTo(1 / 0.85);
    expect(fxRate(quotes, 'JPY', 'EUR')).toBeNull();
    expect(convertAmount(100, 'USD', 'EUR', quotes)).toEqual({ amount: 90, currency: 'EUR' });
    expect(convertAmount(100, 'JPY', 'EUR', quotes)).toBeNull();
  });
  it('lists the FX symbols to fetch', () => {
    expect(fxSymbolsNeeded(['USD', 'EUR', 'GBp', undefined], 'EUR').sort()).toEqual(['GBPEUR=X', 'USDEUR=X']);
    expect(fxSymbolsNeeded(['USD'], 'native')).toEqual([]);
  });
});

describe('positions & summary', () => {
  const quotes = {
    AAPL: q('AAPL', 200, { change: 4, changePercent: 2.04 }),
    ASML: q('ASML', 900, { currency: 'EUR', change: -9, changePercent: -0.99 }),
    VOD: q('VOD', 7000, { currency: 'GBp', change: 100, changePercent: 1.45 }),
    'USDEUR=X': q('USDEUR=X', 0.9),
    'GBPEUR=X': q('GBPEUR=X', 1.2),
  };
  it('value, day and total P/L in native currency', () => {
    const p = positionFor(t('AAPL', { quantity: 10, costPrice: 150 }), quotes.AAPL, 'native', quotes)!;
    expect(p).toMatchObject({ currency: 'USD', value: 2000, dayPL: 40, cost: 1500, totalPL: 500 });
    expect(p.totalPLPct).toBeCloseTo(33.33, 1);
  });
  it('pence are turned into pounds', () => {
    const p = positionFor(t('VOD', { quantity: 100 }), quotes.VOD, 'native', quotes)!;
    expect(p).toMatchObject({ currency: 'GBP', value: 7000, dayPL: 100 });
  });
  it('native: totals per currency; EUR: one total', () => {
    const tick = [t('AAPL', { quantity: 10, costPrice: 150 }), t('ASML', { quantity: 1 }), t('VOD')];
    const nat = summarizeList(tick, quotes, 'native');
    expect(nat.totals.map((x) => x.currency).sort()).toEqual(['EUR', 'USD']);
    expect(nat.up).toBe(2);
    expect(nat.down).toBe(1);
    const eur = summarizeList(tick, quotes, 'EUR');
    expect(eur.totals).toHaveLength(1);
    expect(eur.totals[0].value).toBeCloseTo(2000 * 0.9 + 900);
    expect(eur.totals[0].totalPL).toBeCloseTo(500 * 0.9);
  });
  it('sorting keeps tickers without quotes last', () => {
    const tick = [t('VOD'), t('NOPE'), t('AAPL'), t('ASML')];
    expect(sortTickers(tick, quotes, 'change-desc').map((x) => x.symbol)).toEqual(['AAPL', 'VOD', 'ASML', 'NOPE']);
    expect(sortTickers(tick, quotes, 'change-asc').map((x) => x.symbol)).toEqual(['ASML', 'VOD', 'AAPL', 'NOPE']);
    expect(sortTickers(tick, quotes, 'symbol').map((x) => x.symbol)).toEqual(['AAPL', 'ASML', 'NOPE', 'VOD']);
    expect(sortTickers(tick, quotes, 'manual')).toBe(tick);
  });
});

describe('smart refresh', () => {
  const now = 1_000_000;
  it('normal interval while any market is active', () => {
    expect(nextRefreshDelay([q('A', 1), q('B', 1, { marketState: 'CLOSED' })], 30, true, now)).toEqual({ delayMs: 30_000, slow: false });
    expect(nextRefreshDelay([q('A', 1, { marketState: 'CLOSED' })], 30, false, now).slow).toBe(false);
  });
  it('slow when all closed, waking up at the next session', () => {
    const closed = (at?: number) => q('A', 1, { marketState: 'CLOSED', nextActiveAt: at });
    expect(nextRefreshDelay([closed(), closed()], 30, true, now)).toEqual({ delayMs: SLOW_REFRESH_MS, slow: true });
    expect(nextRefreshDelay([closed(now + 60_000)], 30, true, now)).toEqual({ delayMs: 65_000, slow: true });
    expect(nextRefreshDelay([closed(now + 10_000)], 30, true, now)).toEqual({ delayMs: 30_000, slow: false });
  });
  it('unknown quotes keep normal speed', () => {
    expect(nextRefreshDelay([undefined], 30, true, now).slow).toBe(false);
  });
});

describe('Finnhub', () => {
  it('only plain US symbols go to Finnhub', () => {
    for (const s of ['AAPL', 'BRK-B', 'BRK.B', 'SPY']) expect(isFinnhubSymbol(s)).toBe(true);
    for (const s of ['ASML.AS', 'ABI.BR', '^GSPC', 'EURUSD=X', 'BTC-USD', 'VOD.L']) expect(isFinnhubSymbol(s)).toBe(false);
    expect(toFinnhubSymbol('BRK-B')).toBe('BRK.B');
  });
  it('maps /quote; unknown symbol → null', () => {
    const r = mapFinnhubQuote('AAPL', { c: 201, d: 1, dp: 0.5, h: 202, l: 199, o: 200, pc: 200, t: 1_760_000_000 })!;
    expect(r).toMatchObject({ price: 201, change: 1, changePercent: 0.5, previousClose: 200, source: 'finnhub', currency: 'USD' });
    expect(mapFinnhubQuote('XXXX', { c: 0, d: null, dp: null, h: 0, l: 0, o: 0, pc: 0, t: 0 })).toBeNull();
  });
  it('pre-market trade is tagged PRE', () => {
    const now = new Date('2026-10-26T11:30:00Z'); // Mon 07:30 ET
    const r = mapFinnhubQuote('AAPL', { c: 204, d: 4, dp: 2, pc: 200, t: Math.floor(now.getTime() / 1000) - 60 }, now)!;
    expect(r.marketState).toBe('PRE');
    expect(r.extended).toMatchObject({ session: 'PRE', price: 204, basePrice: 200 });
  });
});

describe('ProviderRouter', () => {
  const fake = (name: string, have: string[]): MarketDataProvider => ({
    name,
    search: async () => [],
    getQuote: async () => null,
    getQuotes: vi.fn(async (syms: string[]) => syms.filter((s) => have.includes(s)).map((s) => q(s, 1, { source: name }))),
    getHistory: async () => null,
    getMarketStatus: () => 'UNKNOWN',
  });
  it('routes by mode', async () => {
    const yf2 = fake('yahoo-finance2', ['AAPL']);
    const http = fake('yahoo-http', ['AAPL']);
    const auto = fake('auto', ['AAPL', 'ASML.AS']);
    const r = new ProviderRouter(yf2, http, auto);
    r.configure({ dataProvider: 'yahoo-http' });
    expect((await r.getQuotes(['AAPL']))[0].source).toBe('yahoo-http');
    r.configure({ dataProvider: 'yahoo-finance2' });
    expect((await r.getQuotes(['AAPL']))[0].source).toBe('yahoo-finance2');
    r.configure({ dataProvider: 'auto' });
    expect((await r.getQuotes(['AAPL']))[0].source).toBe('auto');
  });
  it('finnhub without key falls back to Yahoo and reports it', async () => {
    const auto = fake('auto', ['AAPL']);
    const r = new ProviderRouter(fake('y', []), fake('h', []), auto);
    r.configure({ dataProvider: 'finnhub', finnhubApiKey: '' });
    expect((await r.getQuotes(['AAPL']))[0].source).toBe('auto');
    expect(r.lastError).toMatch(/No Finnhub API key/);
  });
  it('finnhub: US via Finnhub, others via Yahoo', async () => {
    const auto = fake('auto', ['ASML.AS', 'MSFT']);
    const fin: any = {
      setApiKey: () => {},
      hasKey: () => true,
      getQuotes: async (syms: string[]) => ({
        quotes: syms.filter((s) => s === 'AAPL').map((s) => q(s, 1, { source: 'finnhub' })),
        failed: syms.filter((s) => s !== 'AAPL'),
      }),
    };
    const r = new ProviderRouter(fake('y', []), fake('h', []), auto, fin);
    r.configure({ dataProvider: 'finnhub', finnhubApiKey: 'k' });
    const out = await r.getQuotes(['AAPL', 'ASML.AS', 'MSFT']);
    expect(Object.fromEntries(out.map((x) => [x.symbol, x.source]))).toEqual({ AAPL: 'finnhub', 'ASML.AS': 'auto', MSFT: 'auto' });
    expect((auto.getQuotes as any).mock.calls[0][0]).toEqual(['ASML.AS', 'MSFT']);
  });
});

describe('review fixes', () => {
  it('one-shot alert created while already true fires after a real crossing', () => {
    let a = [newAlert({ symbol: 'AAPL', condition: 'price_above', threshold: 150 }, q('AAPL', 200), 'x')];
    a = evaluateAlerts(a, { AAPL: q('AAPL', 140) }).alerts; // moves below: re-arms
    expect(a[0].triggered).toBe(false);
    const r = evaluateAlerts(a, { AAPL: q('AAPL', 160) });
    expect(r.fired).toHaveLength(1);
    expect(r.alerts[0].enabled).toBe(false);
  });
  it('Finnhub null d/dp falls back to c - pc', () => {
    const r = mapFinnhubQuote('AAPL', { c: 210, d: null, dp: null, pc: 200, t: 1_760_000_000 })!;
    expect(r.change).toBe(10);
    expect(r.changePercent).toBeCloseTo(5);
    expect(r.name).toBeUndefined();
  });
  it('direct HTTP mode adds next-open info to closed quotes', async () => {
    const http: MarketDataProvider = {
      name: 'h', search: async () => [], getQuote: async () => null, getHistory: async () => null,
      getMarketStatus: () => 'UNKNOWN',
      getQuotes: async () => [q('AAPL', 1, { marketState: 'CLOSED', exchange: 'NMS' })],
    };
    const r = new ProviderRouter(http, http, http);
    r.configure({ dataProvider: 'yahoo-http' });
    const [out] = await r.getQuotes(['AAPL']);
    // nextActiveAt depends on the wall clock (absent during pre-market); next open always exists.
    expect(out.nextOpenAt).toBeGreaterThan(Date.now());
    expect(out.nextOpenLabel).toMatch(/^Opens /);
  });
});
