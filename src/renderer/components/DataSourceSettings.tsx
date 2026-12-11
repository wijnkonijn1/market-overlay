import React, { useEffect, useState } from 'react';
import { useAppStore } from '../store/appStore';
import { refreshQuotes } from '../services/marketService';
import type { DataProvider } from '../../shared/types';
import type { ProviderTestResult } from '../../shared/ipc';

export const PROVIDER_OPTIONS: { value: DataProvider; label: string; hint: string }[] = [
  {
    value: 'auto',
    label: 'Automatic (Yahoo)',
    hint: 'Yahoo Finance library, falls back to Yahoo direct HTTP. No key needed.',
  },
  {
    value: 'yahoo-finance2',
    label: 'Yahoo Finance (library)',
    hint: 'Only the yahoo-finance2 library, no fallback.',
  },
  {
    value: 'yahoo-http',
    label: 'Yahoo Finance (direct HTTP)',
    hint: 'Only Yahoo’s public chart endpoint. Use this when the library keeps failing.',
  },
  {
    value: 'finnhub',
    label: 'Finnhub (API key)',
    hint: 'Real-time US stocks/ETFs, 60 requests/min on the free plan. Other symbols, search and charts still use Yahoo.',
  },
];

export const PROVIDER_SHORT: Record<string, string> = {
  auto: 'Yahoo',
  'yahoo-finance2': 'Yahoo lib',
  'yahoo-http': 'Yahoo HTTP',
  finnhub: 'Finnhub',
  coingecko: 'CoinGecko',
  'binance-ws': 'Binance',
};

export function DataSourceSettings() {
  const settings = useAppStore((s) => s.settings);
  const update = useAppStore((s) => s.updateSettings);
  const [key, setKey] = useState(settings.finnhubApiKey);
  const [showKey, setShowKey] = useState(false);
  const [testing, setTesting] = useState(false);
  const [result, setResult] = useState<ProviderTestResult | null>(null);

  useEffect(() => setKey(settings.finnhubApiKey), [settings.finnhubApiKey]);

  /** Save to main right away (not the debounced save) so the refresh uses the new source. */
  const applyNow = async () => {
    try {
      await window.marketOverlay.storeSet('settings', useAppStore.getState().settings);
    } catch {
      /* the debounced save still follows */
    }
    void refreshQuotes(true);
  };

  const choose = (p: DataProvider) => {
    setResult(null);
    update({ dataProvider: p });
    void applyNow();
  };

  const saveKey = () => {
    const k = key.trim();
    if (k === settings.finnhubApiKey) return;
    update({ finnhubApiKey: k });
    if (settings.dataProvider === 'finnhub') void applyNow();
  };

  const test = async () => {
    setTesting(true);
    setResult(null);
    try {
      const r = await window.marketOverlay.testProvider(settings.dataProvider, key.trim());
      setResult(r);
    } catch (e) {
      setResult({ ok: false, provider: settings.dataProvider, message: String(e) });
    } finally {
      setTesting(false);
    }
  };

  const current = PROVIDER_OPTIONS.find((o) => o.value === settings.dataProvider) ?? PROVIDER_OPTIONS[0];

  return (
    <>
      <h4 style={{ margin: '12px 0 6px', fontSize: 12 }}>Data source</h4>
      <label className="setting">
        <span>Quotes from</span>
        <select
          aria-label="Data source"
          value={settings.dataProvider}
          onChange={(e) => choose(e.target.value as DataProvider)}
        >
          {PROVIDER_OPTIONS.map((o) => (
            <option key={o.value} value={o.value}>{o.label}</option>
          ))}
        </select>
      </label>
      <p className="hint">{current.hint}</p>
      {settings.dataProvider === 'finnhub' && (
        <label className="setting">
          <span>Finnhub API key (free at finnhub.io → Get free API key)</span>
          <div className="key-row">
            <input
              type={showKey ? 'text' : 'password'}
              aria-label="Finnhub API key"
              placeholder="Paste your key"
              value={key}
              spellCheck={false}
              autoComplete="off"
              onChange={(e) => setKey(e.target.value)}
              onBlur={saveKey}
              onKeyDown={(e) => e.key === 'Enter' && saveKey()}
            />
            <button type="button" className="btn ghost" onClick={() => setShowKey((v) => !v)}>
              {showKey ? 'Hide' : 'Show'}
            </button>
          </div>
        </label>
      )}
      <div className="btn-row">
        <button type="button" className="btn" disabled={testing} onClick={() => void test()}>
          {testing ? 'Testing…' : 'Test connection'}
        </button>
      </div>
      {result && (
        <p className={`hint test-result ${result.ok ? 'ok' : 'fail'}`} role="status">
          {result.ok ? '✓ ' : '✗ '}
          {result.message}
        </p>
      )}
    </>
  );
}
