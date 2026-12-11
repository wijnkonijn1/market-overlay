import React, { useMemo, useState } from 'react';
import { useAppStore } from '../store/appStore';
import type { AlertCondition } from '../../shared/types';
import { ALERT_LABELS, describeAlert, conditionMet } from '../../shared/alerts';
import { refreshQuotes } from '../services/marketService';
import { formatDisplayPrice, signedPct } from '../utils/display';
import { normalizeCurrency } from '../../shared/fx';

const CONDITIONS = Object.keys(ALERT_LABELS) as AlertCondition[];

/**
 * All price alerts, across every watchlist. Alerts are checked on every
 * refresh (their symbols are fetched even when their list isn't shown) and
 * pop up a Windows notification.
 */
export function AlertsPanel() {
  const setPanel = useAppStore((s) => s.setPanel);
  const alerts = useAppStore((s) => s.alerts);
  const watchlists = useAppStore((s) => s.watchlists);
  const quotes = useAppStore((s) => s.quotes);
  const draft = useAppStore((s) => s.alertDraftSymbol);
  const addAlert = useAppStore((s) => s.addAlert);
  const updateAlert = useAppStore((s) => s.updateAlert);
  const removeAlert = useAppStore((s) => s.removeAlert);

  const tickers = useMemo(() => {
    const seen = new Map<string, { symbol: string; displaySymbol: string; type?: any; decimals?: number }>();
    for (const w of watchlists) for (const t of w.tickers) if (!seen.has(t.symbol)) seen.set(t.symbol, t);
    return [...seen.values()].sort((a, b) => a.displaySymbol.localeCompare(b.displaySymbol));
  }, [watchlists]);
  const tickerOf = (sym: string) => tickers.find((t) => t.symbol === sym);

  const [symbol, setSymbol] = useState(draft ?? tickers[0]?.symbol ?? '');
  const [condition, setCondition] = useState<AlertCondition>('price_above');
  const [threshold, setThreshold] = useState('');
  const [repeat, setRepeat] = useState(false);
  const q = quotes[symbol];
  const pct = condition.startsWith('pct');
  const thresholdNum = Number(threshold.replace(',', '.'));
  const valid = symbol && threshold.trim() !== '' && Number.isFinite(thresholdNum);
  const unit = pct ? '%' : q ? normalizeCurrency(q.currency).code === q.currency ? q.currency : `${q.currency} (minor unit)` : '';

  const add = () => {
    if (!valid) return;
    addAlert({ symbol, condition, threshold: thresholdNum, repeat });
    setThreshold('');
    void refreshQuotes(true);
  };

  return (
    <div className="side-panel alerts-panel">
      <div className="panel-header">
        <h3>Alerts</h3>
        <button type="button" className="icon-btn" onClick={() => setPanel('none')}>×</button>
      </div>

      {tickers.length === 0 ? (
        <p className="hint">Add tickers to a watchlist first.</p>
      ) : (
        <div className="alert-form">
          <label className="setting">
            <span>Ticker</span>
            <select aria-label="Alert ticker" value={symbol} onChange={(e) => setSymbol(e.target.value)}>
              {tickers.map((t) => (
                <option key={t.symbol} value={t.symbol}>{t.displaySymbol}</option>
              ))}
            </select>
          </label>
          <label className="setting">
            <span>Condition</span>
            <select aria-label="Alert condition" value={condition} onChange={(e) => setCondition(e.target.value as AlertCondition)}>
              {CONDITIONS.map((c) => (
                <option key={c} value={c}>{ALERT_LABELS[c]}</option>
              ))}
            </select>
          </label>
          <label className="setting">
            <span>
              Value {unit && `(${unit})`}
              {q && (
                <em className="muted">
                  {' '}· now {pct ? signedPct(q.changePercent) : formatDisplayPrice(tickerOf(symbol) ?? { symbol }, q.price, q.currency)}
                </em>
              )}
            </span>
            <input
              type="text"
              inputMode="decimal"
              aria-label="Alert value"
              placeholder={pct ? 'e.g. -3' : q ? String(q.price) : ''}
              value={threshold}
              onChange={(e) => setThreshold(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && add()}
            />
          </label>
          <label className="setting row">
            <span>Repeat (re-arm after the price moves back)</span>
            <input type="checkbox" checked={repeat} onChange={(e) => setRepeat(e.target.checked)} />
          </label>
          <div className="btn-row">
            <button type="button" className="btn" disabled={!valid} onClick={add}>Add alert</button>
          </div>
        </div>
      )}

      <h4 style={{ margin: '12px 0 6px', fontSize: 12 }}>Your alerts ({alerts.length})</h4>
      {alerts.length === 0 && <p className="hint">No alerts yet. Tip: right-click a ticker → Add alert…</p>}
      <div className="alert-list">
        {alerts.map((a) => {
          const t = tickerOf(a.symbol);
          const qq = quotes[a.symbol];
          const status = !a.enabled
            ? a.lastFiredAt
              ? `Fired ${new Date(a.lastFiredAt).toLocaleString([], { dateStyle: 'short', timeStyle: 'short' })} · off`
              : 'Off'
            : a.triggered
              ? 'Condition already true: fires after the price moves back and crosses again'
              : 'Active';
          return (
            <div key={a.id} className={`alert-item ${a.enabled ? '' : 'off'}`}>
              <div className="alert-main">
                <div className="alert-desc">
                  {describeAlert(a, t?.displaySymbol)}
                  {a.repeat && <span className="badge">repeat</span>}
                  {!t && <span className="badge" title="Not in any watchlist">no list</span>}
                </div>
                <div className="hint" style={{ margin: 0 }}>
                  {status}
                  {qq && ` · now ${a.condition.startsWith('pct') ? signedPct(qq.changePercent) : formatDisplayPrice(t ?? { symbol: a.symbol }, qq.price, qq.currency)}`}
                </div>
              </div>
              <input
                type="checkbox"
                title={a.enabled ? 'Switch off' : 'Switch on'}
                aria-label="Alert enabled"
                checked={a.enabled}
                onChange={(e) =>
                  updateAlert(a.id, {
                    enabled: e.target.checked,
                    // Re-enabling while already true must not fire instantly.
                    triggered: e.target.checked && qq ? conditionMet(a, qq) : false,
                  })
                }
              />
              <button type="button" className="icon-btn" title="Delete alert" onClick={() => removeAlert(a.id)}>×</button>
            </div>
          );
        })}
      </div>
      <p className="hint">
        Alerts are checked at every refresh, also for tickers in other lists and while the window is hidden in the
        tray. Notifications use Windows' notification center.
      </p>
    </div>
  );
}
