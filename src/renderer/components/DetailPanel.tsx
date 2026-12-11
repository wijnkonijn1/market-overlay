import React, { useEffect, useState } from 'react';
import { useAppStore } from '../store/appStore';
import { autoDecimalsLabel, DECIMAL_CHOICES } from '../utils/format';
import { formatChangeWith, resolveDecimals } from '../../shared/priceFormat';
import { displayValues, formatDisplayPrice, formatMoney, signedPct } from '../utils/display';
import { positionFor } from '../../shared/positions';
import { describeAlert } from '../../shared/alerts';
import { normalizeCurrency } from '../../shared/fx';
import { PROVIDER_SHORT } from './DataSourceSettings';
import { Sparkline } from './Sparkline';

const parseNum = (s: string): number | undefined => {
  const n = Number(s.replace(/\s/g, '').replace(',', '.'));
  return s.trim() === '' || !Number.isFinite(n) ? undefined : n;
};

export function DetailPanel() {
  const symbol = useAppStore((s) => s.selectedSymbol)!;
  const setPanel = useAppStore((s) => s.setPanel);
  const watchlists = useAppStore((s) => s.watchlists);
  const activeId = useAppStore((s) => s.activeWatchlistId);
  const selectedListId = useAppStore((s) => s.selectedListId);
  // In the All tab the ticker belongs to the list it was clicked in.
  const listId = selectedListId ?? activeId;
  const list = watchlists.find((w) => w.id === listId);
  const quotes = useAppStore((s) => s.quotes);
  const settings = useAppStore((s) => s.settings);
  const sparklines = useAppStore((s) => s.sparklines);
  const allAlerts = useAppStore((s) => s.alerts);
  const alerts = allAlerts.filter((a) => a.symbol === symbol);
  const setTickerDecimals = useAppStore((s) => s.setTickerDecimals);
  const setTickerPosition = useAppStore((s) => s.setTickerPosition);
  const openAlerts = useAppStore((s) => s.openAlerts);

  const t = list?.tickers.find((x) => x.symbol === symbol);
  const q = quotes[symbol];
  const [qty, setQty] = useState(t?.quantity != null ? String(t.quantity) : '');
  const [cost, setCost] = useState(t?.costPrice != null ? String(t.costPrice) : '');
  useEffect(() => {
    setQty(t?.quantity != null ? String(t.quantity) : '');
    setCost(t?.costPrice != null ? String(t.costPrice) : '');
  }, [symbol, t?.quantity, t?.costPrice]);

  const tk = t ?? { symbol };
  const v = q ? displayValues(q, settings.displayCurrency, quotes) : null;
  const spec = v ? resolveDecimals(symbol, t?.type, v.price, t?.decimals) : null;
  const pos = t ? positionFor(t, q, settings.displayCurrency, quotes) : null;
  const dirty = (parseNum(qty) ?? null) !== (t?.quantity ?? null) || (parseNum(cost) ?? null) !== (t?.costPrice ?? null);
  const spark = sparklines[`${symbol}:${settings.chartTimeframe}`];

  return (
    <div className="side-panel detail-panel">
      <div className="panel-header">
        <h3>
          {t?.displaySymbol ?? symbol}
          {q?.name ? <span className="muted"> · {q.name}</span> : null}
          {list && watchlists.length > 1 ? <span className="badge" title="List">{list.name}</span> : null}
        </h3>
        <button type="button" className="icon-btn" onClick={() => setPanel('none')}>×</button>
      </div>

      {q && v && spec ? (
        <>
          <div className="detail-price">
            <span className="big">{formatDisplayPrice(tk, v.price, v.currency)}</span>
            <span className={q.change >= 0 ? 'up' : 'down'}>{formatChangeWith(v.change, v.changePercent, spec)}</span>
          </div>
          {settings.showCharts && (
            <div className="detail-spark">
              <Sparkline data={spark} width={300} height={60} baseline={spark?.timeframe === '1D' ? q.extended?.basePrice ?? q.previousClose : undefined} />
              <span className="hint">{settings.chartTimeframe}</span>
            </div>
          )}
          <div className="hint">
            {q.extended && v.extPrice != null && v.extChange != null && v.basePrice != null && (
              <>
                <div>
                  {q.extended.session === 'PRE' ? 'Pre-market' : 'After hours'}: {formatDisplayPrice(tk, v.extPrice, v.currency)} (
                  {formatChangeWith(v.extChange, q.extended.changePercent, spec)})
                  {q.extended.time ? ` · ${new Date(q.extended.time).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}` : ''}
                </div>
                <div>Last close: {formatDisplayPrice(tk, v.basePrice, v.currency)}</div>
              </>
            )}
            {v.convertedFrom && <div>Native: {formatDisplayPrice(tk, q.price, q.currency)}</div>}
            {q.dayLow != null && q.dayHigh != null && (
              <div>
                Day range: {formatDisplayPrice(tk, q.dayLow, q.currency)} – {formatDisplayPrice(tk, q.dayHigh, q.currency)}
              </div>
            )}
            <div>State: {q.marketState}{q.nextOpenLabel ? ` · ${q.nextOpenLabel}` : ''}</div>
            {q.exchange && <div>Exchange: {q.exchange}</div>}
            <div>
              Source: {q.source ? PROVIDER_SHORT[q.source] ?? q.source : '—'}
              {q.delayed ? ' · may be delayed' : ''}
            </div>
          </div>
        </>
      ) : (
        <div className="hint">No quote loaded.</div>
      )}

      {t && (
        <>
          <h4 className="detail-h">Position</h4>
          <div className="pos-form">
            <label>
              <span>Quantity</span>
              <input type="text" inputMode="decimal" aria-label="Quantity" placeholder="0" value={qty} onChange={(e) => setQty(e.target.value)} />
            </label>
            <label>
              <span>Avg. cost {q ? `(${q.currency})` : ''}</span>
              <input type="text" inputMode="decimal" aria-label="Average cost price" placeholder="optional" value={cost} onChange={(e) => setCost(e.target.value)} />
            </label>
            <button
              type="button"
              className="btn"
              disabled={!dirty}
              onClick={() => setTickerPosition(symbol, parseNum(qty), parseNum(cost), listId)}
            >
              Save
            </button>
          </div>
          {q && normalizeCurrency(q.currency).factor !== 1 && (
            <p className="hint">Prices of this ticker are in {q.currency} (1/100 of {normalizeCurrency(q.currency).code}); enter the cost the same way.</p>
          )}
          {pos && (
            <div className="hint">
              <div>Value: {formatMoney(pos.value, pos.currency)}</div>
              <div>
                Today: <span className={pos.dayPL >= 0 ? 'up' : 'down'}>{formatMoney(pos.dayPL, pos.currency, true)}</span>
              </div>
              {pos.totalPL != null && (
                <div>
                  Since purchase:{' '}
                  <span className={pos.totalPL >= 0 ? 'up' : 'down'}>
                    {formatMoney(pos.totalPL, pos.currency, true)} ({signedPct(pos.totalPLPct)})
                  </span>
                </div>
              )}
            </div>
          )}

          <h4 className="detail-h">Alerts</h4>
          {alerts.length ? (
            <ul className="detail-alerts">
              {alerts.map((a) => (
                <li key={a.id} className={a.enabled ? '' : 'off'}>
                  {describeAlert(a, t.displaySymbol)}
                  {a.enabled ? '' : ' (off)'}
                </li>
              ))}
            </ul>
          ) : (
            <p className="hint">No alerts for this ticker.</p>
          )}
          <div className="btn-row">
            <button type="button" className="btn ghost" onClick={() => openAlerts(symbol)}>Add / manage alerts…</button>
          </div>

          <label className="setting row no-drag">
            <span>Decimals</span>
            <select
              aria-label="Price decimals"
              value={t.decimals === undefined ? 'auto' : String(t.decimals)}
              onChange={(e) => setTickerDecimals(t.symbol, e.target.value === 'auto' ? undefined : Number(e.target.value), listId)}
            >
              <option value="auto">Auto ({autoDecimalsLabel(t.symbol, t.type, q?.price ?? 0)})</option>
              {DECIMAL_CHOICES.map((d) => (
                <option key={d} value={String(d)}>{d}</option>
              ))}
            </select>
          </label>
        </>
      )}
    </div>
  );
}
