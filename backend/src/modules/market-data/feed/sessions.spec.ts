import { describe, it, expect } from 'vitest';
import { etParts, globexClosed, fxClosed, marketClosed } from './sessions';

// Helper: build a UTC instant. Note ET = UTC−4 (EDT, summer) or UTC−5 (EST, winter).
const utc = (y: number, mo: number, d: number, h: number, mi = 0) => Date.UTC(y, mo - 1, d, h, mi);

describe('sessions — ET conversion (DST-correct)', () => {
  it('summer instant maps to EDT (UTC−4)', () => {
    // 2026-07-01 20:00 UTC → 16:00 ET (EDT)
    const p = etParts(utc(2026, 7, 1, 20, 0));
    expect(p.hour).toBe(16);
    expect(p.weekday).toBe(3); // Wednesday
  });
  it('winter instant maps to EST (UTC−5)', () => {
    // 2026-01-07 20:00 UTC → 15:00 ET (EST)
    const p = etParts(utc(2026, 1, 7, 20, 0));
    expect(p.hour).toBe(15);
  });
});

describe('sessions — Globex (futures)', () => {
  it('open mid-session Wednesday afternoon', () => {
    // 2026-07-01 18:00 UTC = 14:00 ET Wed → open
    expect(globexClosed(utc(2026, 7, 1, 18, 0))).toBe(false);
  });
  it('closed during the daily maintenance hour (17:00–18:00 ET)', () => {
    // 2026-07-01 21:30 UTC = 17:30 ET Wed → maintenance halt
    expect(globexClosed(utc(2026, 7, 1, 21, 30))).toBe(true);
  });
  it('reopens after 18:00 ET (Sunday evening)', () => {
    // 2026-07-05 (Sun) 23:00 UTC = 19:00 ET → open
    expect(globexClosed(utc(2026, 7, 5, 23, 0))).toBe(false);
    // 2026-07-05 (Sun) 21:00 UTC = 17:00 ET → still closed (before 18:00)
    expect(globexClosed(utc(2026, 7, 5, 21, 0))).toBe(true);
  });
  it('closed all day Saturday', () => {
    expect(globexClosed(utc(2026, 7, 4, 16, 0))).toBe(true); // Sat
  });
  it('closed Friday from 17:00 ET', () => {
    // 2026-07-03 (Fri) 21:30 UTC = 17:30 ET → closed for the weekend
    expect(globexClosed(utc(2026, 7, 3, 21, 30))).toBe(true);
    // 2026-07-03 (Fri) 20:00 UTC = 16:00 ET → still open
    expect(globexClosed(utc(2026, 7, 3, 20, 0))).toBe(false);
  });
  it('DST boundary day handled (winter): Wed 14:00 ET open, 17:30 ET halted', () => {
    expect(globexClosed(utc(2026, 1, 7, 19, 0))).toBe(false); // 14:00 EST Wed
    expect(globexClosed(utc(2026, 1, 7, 22, 30))).toBe(true); // 17:30 EST Wed halt
  });
});

describe('sessions — FX weekend + dispatch', () => {
  it('FX closed on Saturday, open on a weekday', () => {
    expect(fxClosed(utc(2026, 7, 4, 12, 0))).toBe(true); // Sat
    expect(fxClosed(utc(2026, 7, 1, 12, 0))).toBe(false); // Wed
  });
  it('marketClosed dispatches by category', () => {
    const satNoonUtc = utc(2026, 7, 4, 12, 0);
    expect(marketClosed('CRYPTO', satNoonUtc)).toBe(false); // 24/7
    expect(marketClosed('FX_MAJOR', satNoonUtc)).toBe(true); // weekend
    expect(marketClosed('FUTURES', satNoonUtc)).toBe(true); // Globex closed Sat
  });
});
