import type { Quote } from './types';

export const SLOW_REFRESH_MS = 5 * 60_000;

/**
 * Delay until the next automatic refresh. With smart refresh on and every
 * quote CLOSED (no pre-market, regular, after-hours or crypto), poll every
 * 5 min, but wake up just after the earliest next session start.
 */
export function nextRefreshDelay(
  quotes: Array<Quote | undefined>,
  intervalSec: number,
  smart: boolean,
  now = Date.now()
): { delayMs: number; slow: boolean } {
  const normal = Math.max(1, intervalSec) * 1000;
  if (!smart || !quotes.length || quotes.some((q) => !q || q.marketState !== 'CLOSED')) {
    return { delayMs: normal, slow: false };
  }
  let delay = SLOW_REFRESH_MS;
  const starts = quotes.map((q) => q!.nextActiveAt).filter((t): t is number => !!t && t > now);
  if (starts.length) delay = Math.min(delay, Math.min(...starts) - now + 5_000);
  return { delayMs: Math.max(normal, delay), slow: delay > normal };
}
