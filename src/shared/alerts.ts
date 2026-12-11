/**
 * Price alerts. An alert fires when its condition becomes true:
 *  - one-shot (default): fires once, then is disabled
 *  - repeat: fires, then re-arms once the condition is false again
 *    (so it fires again on the next crossing, not on every refresh)
 * An alert created (or switched on) while its condition is already true starts
 * "triggered" and re-arms the same way, so it fires on the next real crossing.
 */
import type { Alert, AlertCondition, Quote } from './types';

export const ALERT_LABELS: Record<AlertCondition, string> = {
  price_above: 'Price above',
  price_below: 'Price below',
  pct_above: 'Day change % above',
  pct_below: 'Day change % below',
};

export function conditionMet(a: Alert, q: Quote): boolean {
  switch (a.condition) {
    case 'price_above':
      return q.price >= a.threshold;
    case 'price_below':
      return q.price <= a.threshold;
    case 'pct_above':
      return q.changePercent >= a.threshold;
    case 'pct_below':
      return q.changePercent <= a.threshold;
    default:
      return false;
  }
}

export interface AlertEvaluation {
  alerts: Alert[];
  fired: Array<{ alert: Alert; quote: Quote }>;
  changed: boolean;
}

export function evaluateAlerts(
  alerts: Alert[],
  quotes: Record<string, Quote | undefined>,
  now = Date.now()
): AlertEvaluation {
  const fired: AlertEvaluation['fired'] = [];
  let changed = false;
  const next = alerts.map((a) => {
    const q = quotes[a.symbol];
    if (!a.enabled || !q || !Number.isFinite(q.price) || q.price <= 0) return a;
    const met = conditionMet(a, q);
    if (met && !a.triggered) {
      changed = true;
      const updated: Alert = { ...a, triggered: true, lastFiredAt: now, enabled: a.repeat ? true : false };
      fired.push({ alert: updated, quote: q });
      return updated;
    }
    if (!met && a.triggered) {
      changed = true;
      return { ...a, triggered: false };
    }
    return a;
  });
  return { alerts: next, fired, changed };
}

export function describeAlert(a: Pick<Alert, 'symbol' | 'condition' | 'threshold'>, displaySymbol?: string): string {
  const sym = displaySymbol || a.symbol;
  const pct = a.condition.startsWith('pct');
  const op = a.condition.endsWith('above') ? '≥' : '≤';
  const value = pct ? `${a.threshold > 0 ? '+' : ''}${a.threshold}%` : String(a.threshold);
  return `${sym} ${pct ? 'day change ' : ''}${op} ${value}`;
}

/**
 * A new alert starts "triggered" when its condition is already true, so it
 * doesn't fire the moment it's created; it fires on the next crossing.
 */
export function newAlert(
  fields: Pick<Alert, 'symbol' | 'condition' | 'threshold'> & { repeat?: boolean },
  quote: Quote | undefined,
  id: string,
  now = Date.now()
): Alert {
  const base: Alert = {
    id,
    symbol: fields.symbol,
    condition: fields.condition,
    threshold: fields.threshold,
    enabled: true,
    triggered: false,
    repeat: Boolean(fields.repeat),
    createdAt: now,
  };
  return quote ? { ...base, triggered: conditionMet(base, quote) } : base;
}
