import { describe, it, expect } from 'vitest';
import { D } from '../../common/money/decimal';
import { EvalContext, evaluateRule } from './evaluators';
import { updateWatermark, trailingFloor } from './watermark';
import { parseRuleSet } from './rule-set.schema';
import { refDailyLossFirstBreach, refStaticFirstBreach, refTrailingIntradayFirstBreach } from './reference';

function ctx(over: Partial<EvalContext> = {}): EvalContext {
  return {
    initial: D(100000),
    balance: D(100000),
    equity: D(100000),
    dayAnchorBalance: D(100000),
    dayAnchorEquity: D(100000),
    watermark: D(100000),
    openPositions: 0,
    openLots: D(0),
    openContracts: D(0),
    tradedDays: 0,
    profitableDays: 0,
    bestDayProfit: D(0),
    totalProfit: D(0),
    perDayPnl: [],
    minutesSinceLastTrade: null,
    ...over,
  };
}

const rule = (o: object) => parseRuleSet({ rules: [o] }).rules[0];

describe('evaluators — matrix (hand-computed)', () => {
  it('static max drawdown: 10% of $100k → floor $90k; breach below', () => {
    const r = rule({ type: 'static_max_drawdown', scope: 'phase', drawdown: { pct: 10 } });
    expect(evaluateRule(r, ctx({ equity: D(90001) })).breached).toBe(false);
    expect(evaluateRule(r, ctx({ equity: D(89999) })).breached).toBe(true);
    const res = evaluateRule(r, ctx({ equity: D(95000) }));
    expect(res.floor).toBe(90000);
    expect(res.remaining).toBe(5000); // 95000 − 90000
  });

  it('daily loss 5% day-start-balance anchor: floor = anchor − 5% of initial', () => {
    const r = rule({ type: 'max_daily_loss', scope: 'phase', limit: { pct: 5 }, anchor: 'day_start_balance', basis: 'initial' });
    const c = ctx({ dayAnchorBalance: D(102000), equity: D(97001) }); // floor = 102000 − 5000 = 97000
    expect(evaluateRule(r, c).breached).toBe(false);
    expect(evaluateRule(r, ctx({ dayAnchorBalance: D(102000), equity: D(96999) })).breached).toBe(true);
  });

  it('daily loss futures $1,000 session-start anchor', () => {
    const r = rule({ type: 'max_daily_loss', scope: 'phase', limit: { amount: 1000 }, anchor: 'session_start_balance', basis: 'anchor' });
    const c = ctx({ initial: D(50000), dayAnchorBalance: D(50500), equity: D(49500) }); // floor 49500
    expect(evaluateRule(r, c).breached).toBe(false);
    expect(evaluateRule(r, ctx({ initial: D(50000), dayAnchorBalance: D(50500), equity: D(49499) })).breached).toBe(true);
  });

  it('daily loss max(balance,equity) anchor uses the higher snapshot', () => {
    const r = rule({ type: 'max_daily_loss', scope: 'phase', limit: { amount: 2000 }, anchor: 'max_balance_equity', basis: 'anchor' });
    // anchor = max(101000, 103000)=103000; floor=101000
    const c = ctx({ dayAnchorBalance: D(101000), dayAnchorEquity: D(103000), equity: D(101001) });
    expect(evaluateRule(r, c).breached).toBe(false);
    expect(evaluateRule(r, ctx({ dayAnchorBalance: D(101000), dayAnchorEquity: D(103000), equity: D(100999) })).breached).toBe(true);
  });

  it('trailing EOD $2,000 lock-at-initial (Topstep-style): floor freezes at start balance', () => {
    const r = rule({ type: 'trailing_max_drawdown', scope: 'phase', trail: { amount: 2000 }, basis: 'eod', lockAtInitial: true, lockBuffer: 0 });
    const initial = D(50000);
    // watermark 51500 → raw floor 49500 (< 50000, not locked yet)
    expect(evaluateRule(r, ctx({ initial, watermark: D(51500), equity: D(49600) })).floor).toBe(49500);
    // watermark 53000 → raw 51000 ≥ 50000 → LOCKED at 50000
    const locked = evaluateRule(r, ctx({ initial, watermark: D(53000), equity: D(50500) }));
    expect(locked.floor).toBe(50000);
    expect(locked.locked).toBe(true);
    expect(locked.breached).toBe(false);
    expect(evaluateRule(r, ctx({ initial, watermark: D(53000), equity: D(49999) })).breached).toBe(true);
  });

  it('trailing intraday +$100 buffer (Apex/MFFU-style)', () => {
    const r = rule({ type: 'trailing_max_drawdown', scope: 'phase', trail: { amount: 4500 }, basis: 'intraday', lockAtInitial: true, lockBuffer: 100 });
    const initial = D(150000);
    // watermark 155000 → raw 150500 ≥ 150100 → locked at 150100
    const res = evaluateRule(r, ctx({ initial, watermark: D(155000), equity: D(150200) }));
    expect(res.floor).toBe(150100);
    expect(res.locked).toBe(true);
  });

  it('profit target: 10% of $100k → need balance ≥ $110k (closed)', () => {
    const r = rule({ type: 'profit_target', scope: 'phase', target: { pct: 10 } });
    expect(evaluateRule(r, ctx({ balance: D(109999) })).satisfied).toBe(false);
    expect(evaluateRule(r, ctx({ balance: D(110000) })).satisfied).toBe(true);
    expect(evaluateRule(r, ctx({ balance: D(104000) })).remaining).toBe(6000);
  });

  it('min trading days counts profitable days when required', () => {
    const r = rule({ type: 'min_trading_days', scope: 'phase', days: 3, requireProfitable: true });
    expect(evaluateRule(r, ctx({ tradedDays: 5, profitableDays: 2 })).satisfied).toBe(false);
    expect(evaluateRule(r, ctx({ tradedDays: 5, profitableDays: 3 })).satisfied).toBe(true);
  });
});

describe('evaluators — consistency math', () => {
  const r = rule({ type: 'consistency', scope: 'funded', maxBestDayPct: 40 });
  it('N/A until in profit', () => {
    expect(evaluateRule(r, ctx({ totalProfit: D(0) })).satisfied).toBeNull();
  });
  it('best day 40% of total → satisfied at the boundary', () => {
    const res = evaluateRule(r, ctx({ totalProfit: D(10000), bestDayProfit: D(4000) }));
    expect(res.observed).toBe(40);
    expect(res.satisfied).toBe(true);
    expect(res.remaining).toBe(0);
  });
  it('best day too concentrated → exact extra profit needed on other days', () => {
    // best $4,000, total $6,000 → 66.7%. Need total ≥ 4000/0.40 = $10,000 → $4,000 more.
    const res = evaluateRule(r, ctx({ totalProfit: D(6000), bestDayProfit: D(4000) }));
    expect(res.satisfied).toBe(false);
    expect(res.remaining).toBe(4000);
  });
});

describe('evaluators — property: engine matches the straight-line reference (2,000 paths)', () => {
  // A tiny seeded PRNG (Math.random is unavailable in workflow scripts, but fine in tests; still, keep
  // it deterministic for reproducibility).
  let s = 123456789;
  const rnd = () => {
    s = (1103515245 * s + 12345) & 0x7fffffff;
    return s / 0x7fffffff;
  };

  it('trailing intraday DD: first-breach index matches over random paths', () => {
    for (let t = 0; t < 2000; t++) {
      const initial = 50000;
      const trail = 2000 + Math.floor(rnd() * 3000);
      const lock = rnd() < 0.5;
      const buffer = lock ? (rnd() < 0.5 ? 0 : 100) : 0;
      const len = 5 + Math.floor(rnd() * 30);
      const seq: number[] = [];
      let e = initial;
      for (let i = 0; i < len; i++) {
        e += Math.round((rnd() - 0.45) * 1500);
        seq.push(e);
      }
      const r = rule({ type: 'trailing_max_drawdown', scope: 'phase', trail: { amount: trail }, basis: 'intraday', lockAtInitial: lock, lockBuffer: buffer });

      // Engine: walk the path, updating the watermark, find first breach.
      let wm = D(initial);
      let engineIdx: number | null = null;
      for (let i = 0; i < seq.length; i++) {
        wm = updateWatermark(wm, D(seq[i]));
        const res = evaluateRule(r, ctx({ initial: D(initial), equity: D(seq[i]), watermark: wm }));
        if (res.breached) { engineIdx = i; break; }
      }
      const refIdx = refTrailingIntradayFirstBreach(seq, initial, trail, lock, buffer);
      expect(engineIdx).toBe(refIdx);
    }
  });

  it('static + daily-loss: first-breach index matches over random paths', () => {
    for (let t = 0; t < 2000; t++) {
      const initial = 100000;
      const dd = 5000 + Math.floor(rnd() * 8000);
      const anchor = initial + Math.round((rnd() - 0.5) * 6000);
      const limit = 2000 + Math.floor(rnd() * 4000);
      const len = 5 + Math.floor(rnd() * 25);
      const seq: number[] = [];
      let e = initial;
      for (let i = 0; i < len; i++) { e += Math.round((rnd() - 0.5) * 3000); seq.push(e); }

      const sRule = rule({ type: 'static_max_drawdown', scope: 'phase', drawdown: { amount: dd } });
      const dRule = rule({ type: 'max_daily_loss', scope: 'phase', limit: { amount: limit }, anchor: 'day_start_balance', basis: 'anchor' });

      const engineStatic = firstBreach(seq, (eq) => evaluateRule(sRule, ctx({ initial: D(initial), equity: D(eq) })).breached);
      const engineDaily = firstBreach(seq, (eq) => evaluateRule(dRule, ctx({ initial: D(initial), dayAnchorBalance: D(anchor), equity: D(eq) })).breached);

      expect(engineStatic).toBe(refStaticFirstBreach(seq, initial, dd));
      expect(engineDaily).toBe(refDailyLossFirstBreach(seq, anchor, limit));
    }
  });
});

function firstBreach(seq: number[], breached: (eq: number) => boolean): number | null {
  for (let i = 0; i < seq.length; i++) if (breached(seq[i])) return i;
  return null;
}

describe('watermark — lock is monotonic', () => {
  it('once raw floor reaches the lock target it never exceeds it', () => {
    const initial = D(50000);
    const trail = D(2000);
    let wm = initial;
    let lastFloor = D(-Infinity);
    for (const eq of [50500, 51000, 52000, 53000, 54000, 55000]) {
      wm = updateWatermark(wm, D(eq));
      const floor = trailingFloor(wm, trail, true, D(0), initial);
      expect(floor.gte(lastFloor)).toBe(true); // non-decreasing
      expect(floor.lte(initial)).toBe(true); // capped at the lock target
      lastFloor = floor;
    }
    expect(lastFloor.toNumber()).toBe(50000);
  });
});
