/**
 * Picks the quote source from settings.dataProvider:
 *  - auto            yahoo-finance2 → Yahoo HTTP → CoinGecko (crypto)
 *  - yahoo-finance2  only the yahoo-finance2 library
 *  - yahoo-http      only Yahoo's public chart endpoint
 *  - finnhub         Finnhub for US stocks/ETFs; everything else, and any
 *                    symbol Finnhub can't serve, via "auto"
 * Search and charts always use Yahoo (auto), whatever the setting.
 */
import type { DataProvider, Quote, SearchResult, SparklineData, Timeframe, MarketState } from '../../shared/types';
import { normalizeSymbol } from '../../shared/cryptoMap';
import type { MarketDataProvider } from './types';
import { CompositeProvider } from './CompositeProvider';
import { YahooFinance2Provider } from './YahooFinance2Provider';
import { YahooHttpProvider } from './YahooHttpProvider';
import { FinnhubProvider, isFinnhubSymbol } from './FinnhubProvider';
import { getMarketStateForSymbol, enrichQuoteWithNextOpen } from './marketHours';

export interface ProviderTestResult {
  ok: boolean;
  provider: DataProvider;
  message: string;
  price?: number;
  source?: string;
}

export const PROVIDER_LABELS: Record<DataProvider, string> = {
  auto: 'Automatic (Yahoo)',
  'yahoo-finance2': 'Yahoo Finance (library)',
  'yahoo-http': 'Yahoo Finance (direct HTTP)',
  finnhub: 'Finnhub (API key)',
};

export class ProviderRouter implements MarketDataProvider {
  readonly name = 'router';
  mode: DataProvider = 'auto';
  /** Last problem with the chosen source (shown in the UI); null = fine. */
  lastError: string | null = null;

  constructor(
    readonly yf2: MarketDataProvider = new YahooFinance2Provider(),
    readonly http: MarketDataProvider = new YahooHttpProvider(),
    readonly auto: MarketDataProvider = new CompositeProvider({ primary: yf2, http }),
    readonly finnhub: FinnhubProvider = new FinnhubProvider()
  ) {}

  configure(opts: { dataProvider?: DataProvider; finnhubApiKey?: string }): void {
    const next = opts.dataProvider ?? 'auto';
    if (next !== this.mode) this.lastError = null;
    this.mode = (['auto', 'yahoo-finance2', 'yahoo-http', 'finnhub'] as const).includes(next) ? next : 'auto';
    this.finnhub.setApiKey(opts.finnhubApiKey ?? '');
  }

  search(query: string): Promise<SearchResult[]> {
    return this.auto.search(query);
  }

  getHistory(symbol: string, timeframe: Timeframe): Promise<SparklineData | null> {
    return this.auto.getHistory(symbol, timeframe);
  }

  getMarketStatus(symbol: string, quote?: Quote): MarketState {
    if (quote?.marketState) return quote.marketState;
    return getMarketStateForSymbol(symbol, quote?.exchange);
  }

  async getQuote(symbol: string): Promise<Quote | null> {
    const [q] = await this.getQuotes([symbol]);
    return q ?? null;
  }

  async getQuotes(symbols: string[]): Promise<Quote[]> {
    if (!symbols.length) return [];
    switch (this.mode) {
      case 'yahoo-finance2':
      case 'yahoo-http': {
        const p = this.mode === 'yahoo-finance2' ? this.yf2 : this.http;
        try {
          // The HTTP provider doesn't add next-open/next-session itself.
          const quotes = (await p.getQuotes(symbols)).map(enrichQuoteWithNextOpen);
          this.lastError = quotes.length ? null : `${PROVIDER_LABELS[this.mode]} returned no data`;
          return quotes;
        } catch (e) {
          this.lastError = `${PROVIDER_LABELS[this.mode]}: ${e instanceof Error ? e.message : String(e)}`;
          return [];
        }
      }
      case 'finnhub': {
        const fin = symbols.filter(isFinnhubSymbol);
        const rest = symbols.filter((s) => !isFinnhubSymbol(s));
        if (!this.finnhub.hasKey()) {
          this.lastError = 'No Finnhub API key: using Yahoo';
          return this.auto.getQuotes(symbols);
        }
        const r = await this.finnhub.getQuotes(fin);
        this.lastError = r.error ? `${r.error.message}: using Yahoo for ${r.failed.length} symbol(s)` : null;
        const fallback = [...rest, ...r.failed];
        const extra = fallback.length ? await this.auto.getQuotes(fallback) : [];
        return [...r.quotes, ...extra];
      }
      default: {
        const quotes = await this.auto.getQuotes(symbols);
        this.lastError = quotes.length ? null : 'Yahoo returned no data';
        return quotes;
      }
    }
  }

  /** "Test connection" in Settings: one quote for a well-known symbol. */
  async test(mode: DataProvider, finnhubApiKey: string, symbol = 'AAPL'): Promise<ProviderTestResult> {
    const sym = normalizeSymbol(symbol);
    try {
      let q: Quote | null = null;
      if (mode === 'finnhub') {
        const f = new FinnhubProvider();
        f.setApiKey(finnhubApiKey);
        q = await f.getQuote(sym);
      } else {
        const p = mode === 'yahoo-finance2' ? this.yf2 : mode === 'yahoo-http' ? this.http : this.auto;
        q = (await p.getQuotes([sym]))[0] ?? null;
      }
      if (!q) return { ok: false, provider: mode, message: `No quote for ${sym}` };
      return {
        ok: true,
        provider: mode,
        price: q.price,
        source: q.source,
        message: `${sym} ${q.price.toFixed(2)} ${q.currency} via ${q.source ?? PROVIDER_LABELS[mode]}`,
      };
    } catch (e) {
      return { ok: false, provider: mode, message: e instanceof Error ? e.message : String(e) };
    }
  }
}

export const marketDataService = new ProviderRouter();
