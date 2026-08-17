import { describe, it, expect } from 'vitest';
import { dayKey, isBoundaryMinute, tzParts, daysBetween } from './day-boundary';

const utc = (y: number, mo: number, d: number, h: number, mi = 0, s = 0) => Date.UTC(y, mo - 1, d, h, mi, s);

describe('day-boundary — tzParts (DST)', () => {
  it('summer EDT (UTC−4) vs winter EST (UTC−5)', () => {
    expect(tzParts(utc(2026, 7, 1, 20), 'America/New_York').hour).toBe(16); // EDT
    expect(tzParts(utc(2026, 1, 7, 20), 'America/New_York').hour).toBe(15); // EST
  });
});

describe('day-boundary — futures 17:00 America/New_York', () => {
  const TZ = 'America/New_York';
  const B = '17:00';
  it('before the boundary belongs to the previous trading day', () => {
    // 2026-07-01 20:30 UTC = 16:30 ET → before 17:00 → trading day is 2026-06-30
    expect(dayKey(utc(2026, 7, 1, 20, 30), TZ, B)).toBe('2026-06-30');
  });
  it('a fill at EXACTLY 17:00:00 ET counts for the NEW trading day', () => {
    // 2026-07-01 21:00:00 UTC = 17:00:00 ET → new day 2026-07-01
    expect(dayKey(utc(2026, 7, 1, 21, 0, 0), TZ, B)).toBe('2026-07-01');
    // one second before → still the old day
    expect(dayKey(utc(2026, 7, 1, 20, 59, 59), TZ, B)).toBe('2026-06-30');
  });
  it('isBoundaryMinute true only at 17:00 ET', () => {
    expect(isBoundaryMinute(utc(2026, 7, 1, 21, 0), TZ, B)).toBe(true); // 17:00 ET
    expect(isBoundaryMinute(utc(2026, 7, 1, 21, 1), TZ, B)).toBe(false);
    expect(isBoundaryMinute(utc(2026, 1, 7, 22, 0), TZ, B)).toBe(true); // 17:00 EST (winter)
  });
  it('DST spring-forward day: boundary key stays consistent', () => {
    // US DST starts 2026-03-08. 2026-03-09 20:30 UTC = 16:30 EDT → before 17:00 → day 2026-03-08.
    expect(dayKey(utc(2026, 3, 9, 20, 30), TZ, B)).toBe('2026-03-08');
    // 2026-03-09 21:00 UTC = 17:00 EDT → new day 2026-03-09.
    expect(dayKey(utc(2026, 3, 9, 21, 0), TZ, B)).toBe('2026-03-09');
  });
});

describe('day-boundary — FX 00:00 Europe/Berlin', () => {
  const TZ = 'Europe/Berlin';
  const B = '00:00';
  it('midnight Berlin is the boundary; the key is that calendar date', () => {
    // 2026-07-01 22:00 UTC = 2026-07-02 00:00 CEST → new day 2026-07-02
    expect(dayKey(utc(2026, 7, 1, 22, 0, 0), TZ, B)).toBe('2026-07-02');
    expect(isBoundaryMinute(utc(2026, 7, 1, 22, 0), TZ, B)).toBe(true);
    // 2026-07-01 21:59 UTC = 23:59 CEST → still 2026-07-01
    expect(dayKey(utc(2026, 7, 1, 21, 59), TZ, B)).toBe('2026-07-01');
  });
});

describe('day-boundary — daysBetween', () => {
  it('counts whole days', () => {
    expect(daysBetween(utc(2026, 7, 1, 12), utc(2026, 7, 5, 11))).toBe(3);
  });
});
