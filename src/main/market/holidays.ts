/**
 * Exchange holidays and early closes, computed from rules (no yearly list to
 * maintain). Covers the regular calendars of NYSE/Nasdaq, Euronext, Xetra and
 * the LSE. Tokyo and Hong Kong only get their fixed year-end closures. One-off
 * closures (national mourning days etc.) are not known in advance.
 */
export type HolidayCalendar = 'US' | 'LONDON' | 'EURONEXT' | 'XETRA' | 'TOKYO' | 'HONG_KONG';

export interface DayInfo {
  /** Exchange closed all day. */
  closed: boolean;
  /** Regular session ends early, minutes after local midnight. */
  earlyClose?: number;
  name: string;
}

const key = (m: number, d: number) => `${m}-${d}`;

/** Day of week 0=Sun..6=Sat for a calendar date (no time zone involved). */
export function weekday(y: number, m: number, d: number): number {
  return new Date(Date.UTC(y, m - 1, d)).getUTCDay();
}

function addDays(y: number, m: number, d: number, n: number): [number, number, number] {
  const t = new Date(Date.UTC(y, m - 1, d + n));
  return [t.getUTCFullYear(), t.getUTCMonth() + 1, t.getUTCDate()];
}

/** Western Easter Sunday (anonymous Gregorian algorithm). */
export function easterSunday(y: number): [number, number] {
  const a = y % 19;
  const b = Math.floor(y / 100);
  const c = y % 100;
  const d = Math.floor(b / 4);
  const e = b % 4;
  const f = Math.floor((b + 8) / 25);
  const g = Math.floor((b - f + 1) / 3);
  const h = (19 * a + b - d - g + 15) % 30;
  const i = Math.floor(c / 4);
  const k = c % 4;
  const l = (32 + 2 * e + 2 * i - h - k) % 7;
  const m = Math.floor((a + 11 * h + 22 * l) / 451);
  const month = Math.floor((h + l - 7 * m + 114) / 31);
  const day = ((h + l - 7 * m + 114) % 31) + 1;
  return [month, day];
}

/** n-th (1-based) weekday of a month; n = -1 → last. */
export function nthWeekday(y: number, m: number, wd: number, n: number): number {
  if (n > 0) {
    const first = weekday(y, m, 1);
    return 1 + ((wd - first + 7) % 7) + (n - 1) * 7;
  }
  const last = new Date(Date.UTC(y, m, 0)).getUTCDate();
  const lw = weekday(y, m, last);
  return last - ((lw - wd + 7) % 7);
}

function easterOffset(y: number, n: number): [number, number] {
  const [m, d] = easterSunday(y);
  const [, mm, dd] = addDays(y, m, d, n);
  return [mm, dd];
}

/** US rule: Saturday → Friday before, Sunday → Monday after. */
function usObserved(y: number, m: number, d: number): [number, number, number] {
  const wd = weekday(y, m, d);
  if (wd === 6) return addDays(y, m, d, -1);
  if (wd === 0) return addDays(y, m, d, 1);
  return [y, m, d];
}

type Table = Map<string, DayInfo>;
const cache = new Map<string, Table>();

function put(t: Table, y: number, date: [number, number, number] | [number, number], info: DayInfo) {
  const [yy, m, d] = date.length === 3 ? date : [y, date[0], date[1]];
  if (yy !== y) return; // observed date fell into another year
  if (weekday(y, m, d) % 6 === 0) return; // weekends are closed anyway
  if (!t.has(key(m, d))) t.set(key(m, d), info);
}

function usTable(y: number): Table {
  const t: Table = new Map();
  const closed = (name: string): DayInfo => ({ closed: true, name });
  // NYSE does not move New Year's Day back to Dec 31 when it falls on a Saturday.
  if (weekday(y, 1, 1) !== 6) put(t, y, usObserved(y, 1, 1), closed("New Year's Day"));
  put(t, y, [1, nthWeekday(y, 1, 1, 3)], closed('Martin Luther King Jr. Day'));
  put(t, y, [2, nthWeekday(y, 2, 1, 3)], closed("Washington's Birthday"));
  put(t, y, easterOffset(y, -2), closed('Good Friday'));
  put(t, y, [5, nthWeekday(y, 5, 1, -1)], closed('Memorial Day'));
  if (y >= 2022) put(t, y, usObserved(y, 6, 19), closed('Juneteenth'));
  put(t, y, usObserved(y, 7, 4), closed('Independence Day'));
  put(t, y, [9, nthWeekday(y, 9, 1, 1)], closed('Labor Day'));
  const thanks = nthWeekday(y, 11, 4, 4);
  put(t, y, [11, thanks], closed('Thanksgiving Day'));
  put(t, y, usObserved(y, 12, 25), closed('Christmas Day'));
  // Early closes at 13:00 ET (only when that day is not itself a holiday).
  const early = (name: string): DayInfo => ({ closed: false, earlyClose: 13 * 60, name });
  put(t, y, [7, 3], early('Independence Day (early close)'));
  put(t, y, addDays(y, 11, thanks, 1), early('Day after Thanksgiving (early close)'));
  put(t, y, [12, 24], early('Christmas Eve (early close)'));
  return t;
}

function euronextTable(y: number): Table {
  const t: Table = new Map();
  const c = (name: string): DayInfo => ({ closed: true, name });
  put(t, y, [1, 1], c("New Year's Day"));
  put(t, y, easterOffset(y, -2), c('Good Friday'));
  put(t, y, easterOffset(y, 1), c('Easter Monday'));
  put(t, y, [5, 1], c('Labour Day'));
  put(t, y, [12, 25], c('Christmas Day'));
  put(t, y, [12, 26], c('Boxing Day'));
  put(t, y, [12, 24], { closed: false, earlyClose: 14 * 60 + 5, name: 'Christmas Eve (early close)' });
  put(t, y, [12, 31], { closed: false, earlyClose: 14 * 60 + 5, name: "New Year's Eve (early close)" });
  return t;
}

function xetraTable(y: number): Table {
  const t: Table = new Map();
  const c = (name: string): DayInfo => ({ closed: true, name });
  put(t, y, [1, 1], c("New Year's Day"));
  put(t, y, easterOffset(y, -2), c('Good Friday'));
  put(t, y, easterOffset(y, 1), c('Easter Monday'));
  put(t, y, [5, 1], c('Labour Day'));
  put(t, y, [12, 24], c('Christmas Eve'));
  put(t, y, [12, 25], c('Christmas Day'));
  put(t, y, [12, 26], c('Boxing Day'));
  put(t, y, [12, 31], c("New Year's Eve"));
  return t;
}

function londonTable(y: number): Table {
  const t: Table = new Map();
  const c = (name: string): DayInfo => ({ closed: true, name });
  // New Year: Sat/Sun → following Monday.
  const ny = weekday(y, 1, 1);
  put(t, y, [1, ny === 6 ? 3 : ny === 0 ? 2 : 1], c("New Year's Day"));
  put(t, y, easterOffset(y, -2), c('Good Friday'));
  put(t, y, easterOffset(y, 1), c('Easter Monday'));
  put(t, y, [5, nthWeekday(y, 5, 1, 1)], c('Early May bank holiday'));
  put(t, y, [5, nthWeekday(y, 5, 1, -1)], c('Spring bank holiday'));
  put(t, y, [8, nthWeekday(y, 8, 1, -1)], c('Summer bank holiday'));
  const xmas = weekday(y, 12, 25);
  if (xmas === 6) {
    put(t, y, [12, 27], c('Christmas Day (substitute)'));
    put(t, y, [12, 28], c('Boxing Day (substitute)'));
  } else if (xmas === 0) {
    put(t, y, [12, 26], c('Boxing Day'));
    put(t, y, [12, 27], c('Christmas Day (substitute)'));
  } else if (xmas === 5) {
    put(t, y, [12, 25], c('Christmas Day'));
    put(t, y, [12, 28], c('Boxing Day (substitute)'));
  } else {
    put(t, y, [12, 25], c('Christmas Day'));
    put(t, y, [12, 26], c('Boxing Day'));
  }
  put(t, y, [12, 24], { closed: false, earlyClose: 12 * 60 + 30, name: 'Christmas Eve (early close)' });
  put(t, y, [12, 31], { closed: false, earlyClose: 12 * 60 + 30, name: "New Year's Eve (early close)" });
  return t;
}

function tokyoTable(y: number): Table {
  const t: Table = new Map();
  const c = (name: string): DayInfo => ({ closed: true, name });
  put(t, y, [1, 1], c('New Year holiday'));
  put(t, y, [1, 2], c('New Year holiday'));
  put(t, y, [1, 3], c('New Year holiday'));
  put(t, y, [12, 31], c('Year-end holiday'));
  return t;
}

function hongKongTable(y: number): Table {
  const t: Table = new Map();
  const c = (name: string): DayInfo => ({ closed: true, name });
  put(t, y, [1, 1], c("New Year's Day"));
  put(t, y, easterOffset(y, -2), c('Good Friday'));
  put(t, y, easterOffset(y, 1), c('Easter Monday'));
  put(t, y, [12, 25], c('Christmas Day'));
  put(t, y, [12, 26], c('Boxing Day'));
  return t;
}

const BUILDERS: Record<HolidayCalendar, (y: number) => Table> = {
  US: usTable,
  LONDON: londonTable,
  EURONEXT: euronextTable,
  XETRA: xetraTable,
  TOKYO: tokyoTable,
  HONG_KONG: hongKongTable,
};

/** Holiday / early-close info for a local calendar date, or null for a normal day. */
export function getDayInfo(cal: HolidayCalendar, y: number, m: number, d: number): DayInfo | null {
  const ck = `${cal}:${y}`;
  let t = cache.get(ck);
  if (!t) {
    t = BUILDERS[cal](y);
    cache.set(ck, t);
  }
  return t.get(key(m, d)) ?? null;
}
