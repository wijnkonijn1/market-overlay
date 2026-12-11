import { describe, it, expect } from 'vitest';
import { getDayInfo, easterSunday, nthWeekday } from '../src/main/market/holidays';
import { stateFromCalendar, CALENDARS, getNextOpenTime, getNextSessionStart } from '../src/main/market/marketHours';

const closedDays = (cal: Parameters<typeof getDayInfo>[0], y: number) => {
  const out: string[] = [];
  for (let m = 1; m <= 12; m++) for (let d = 1; d <= 31; d++) {
    const i = getDayInfo(cal, y, m, d);
    if (i?.closed) out.push(`${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`);
  }
  return out;
};

describe('date helpers', () => {
  it('easter', () => {
    expect(easterSunday(2026)).toEqual([4, 5]);
    expect(easterSunday(2027)).toEqual([3, 28]);
    expect(easterSunday(2025)).toEqual([4, 20]);
  });
  it('nth weekday', () => {
    expect(nthWeekday(2026, 11, 4, 4)).toBe(26); // Thanksgiving 2026
    expect(nthWeekday(2026, 5, 1, -1)).toBe(25); // Memorial Day 2026
  });
});

describe('NYSE', () => {
  it('2026 full closures match the published NYSE calendar', () => {
    expect(closedDays('US', 2026)).toEqual([
      '01-01', '01-19', '02-16', '04-03', '05-25', '06-19', '07-03', '09-07', '11-26', '12-25',
    ]);
  });
  it('2027 (Christmas & New Year on Saturday)', () => {
    // Jun 19 2027 is Sat → Fri 18; Jul 4 Sun → Mon 5; Dec 25 Sat → Fri 24; Jan 1 2028 Sat → not observed.
    expect(closedDays('US', 2027)).toEqual([
      '01-01', '01-18', '02-15', '03-26', '05-31', '06-18', '07-05', '09-06', '11-25', '12-24',
    ]);
  });
  it('early closes at 13:00 ET', () => {
    expect(getDayInfo('US', 2026, 11, 27)).toMatchObject({ closed: false, earlyClose: 780 });
    expect(getDayInfo('US', 2026, 12, 24)).toMatchObject({ earlyClose: 780 });
  });
  it('Thanksgiving is CLOSED, day after closes at 13:00 with after-hours until 17:00', () => {
    const us = CALENDARS.US;
    expect(stateFromCalendar(us, new Date('2026-11-26T15:00:00Z'))).toBe('CLOSED');
    expect(stateFromCalendar(us, new Date('2026-11-27T17:30:00Z'))).toBe('REGULAR'); // 12:30 ET
    expect(stateFromCalendar(us, new Date('2026-11-27T18:30:00Z'))).toBe('POST'); // 13:30 ET
    expect(stateFromCalendar(us, new Date('2026-11-27T22:30:00Z'))).toBe('CLOSED'); // 17:30 ET
  });
  it('next open skips the holiday; next session is the following pre-market', () => {
    const wedEvening = new Date('2026-11-26T02:00:00Z'); // Wed 25 Nov 21:00 ET
    expect(new Date(getNextOpenTime('AAPL', 'NMS', wedEvening)!.at).toISOString()).toBe('2026-11-27T14:30:00.000Z');
    expect(new Date(getNextSessionStart('AAPL', 'NMS', wedEvening)!).toISOString()).toBe('2026-11-27T09:00:00.000Z');
    expect(getNextSessionStart('AAPL', 'NMS', new Date('2026-11-27T15:00:00Z'))).toBeNull();
  });
});

describe('Europe', () => {
  it('Euronext 2026', () => {
    expect(closedDays('EURONEXT', 2026)).toEqual(['01-01', '04-03', '04-06', '05-01', '12-25']);
    // Dec 26 2026 is a Saturday.
    expect(getDayInfo('EURONEXT', 2026, 12, 31)).toMatchObject({ earlyClose: 14 * 60 + 5 });
    expect(stateFromCalendar(CALENDARS.EURONEXT, new Date('2026-12-31T14:00:00Z'))).toBe('CLOSED'); // 15:00 Paris
  });
  it('Xetra 2026', () => {
    expect(closedDays('XETRA', 2026)).toEqual(['01-01', '04-03', '04-06', '05-01', '12-24', '12-25', '12-31']);
  });
  it('London 2026 & substitute days in 2027', () => {
    expect(closedDays('LONDON', 2026)).toEqual(['01-01', '04-03', '04-06', '05-04', '05-25', '08-31', '12-25', '12-28']);
    expect(closedDays('LONDON', 2027).slice(-2)).toEqual(['12-27', '12-28']);
  });
});
