import { describe, it, expect } from 'vitest';
import { AssetClass } from '@prisma/client';
import { parseRuleSet } from './rule-set.schema';
import { canonicalize, ruleSetHash } from './canonical';
import { buildRulebookProgram, ProgramInput } from './rulebook';

const program: ProgramInput = {
  slug: 'fx-2step-100k',
  name: 'FX 2 Step $100k',
  assetClass: 'FX' as AssetClass,
  accountSize: 100000,
  currency: 'USD',
  priceMinor: 54000,
  priceCurrency: 'USD',
  model: 'TWO_STEP',
  profitSplitPct: 80,
  dayBoundaryTz: 'Europe/Berlin',
  phases: [
    { index: 0, kind: 'EVALUATION', label: 'Phase 1' },
    { index: 1, kind: 'EVALUATION', label: 'Phase 2' },
    { index: 2, kind: 'FUNDED', label: 'Funded' },
  ],
};

const doc = parseRuleSet({
  rules: [
    { type: 'profit_target', scope: 'phase', phaseIndex: 0, target: { pct: 10 } },
    { type: 'profit_target', scope: 'phase', phaseIndex: 1, target: { pct: 5 } },
    { type: 'max_daily_loss', scope: 'phase', limit: { pct: 5 }, anchor: 'day_start_balance', basis: 'initial' },
    { type: 'static_max_drawdown', scope: 'phase', drawdown: { pct: 10 } },
    { type: 'min_trading_days', scope: 'phase', days: 4 },
    { type: 'static_max_drawdown', scope: 'funded', drawdown: { pct: 10 } },
  ],
});

describe('rule-set schema', () => {
  it('rejects a threshold with neither pct nor amount', () => {
    expect(() =>
      parseRuleSet({ rules: [{ type: 'profit_target', scope: 'phase', target: {} }] }),
    ).toThrow();
  });

  it('rejects an unknown rule type', () => {
    expect(() => parseRuleSet({ rules: [{ type: 'nonsense', scope: 'phase' }] })).toThrow();
  });

  it('accepts a valid document', () => {
    expect(doc.rules.length).toBe(6);
  });
});

describe('canonical hash', () => {
  it('is stable regardless of key order', () => {
    const a = { rules: [{ type: 'x', a: 1, b: 2 }] };
    const b = { rules: [{ type: 'x', b: 2, a: 1 }] };
    expect(canonicalize(a)).toBe(canonicalize(b));
    expect(ruleSetHash(a)).toBe(ruleSetHash(b));
  });

  it('changes when a value changes', () => {
    expect(ruleSetHash({ pct: 10 })).not.toBe(ruleSetHash({ pct: 5 }));
  });
});

describe('rulebook generator (marketing = engine)', () => {
  const rb = buildRulebookProgram(program, doc, 1, ruleSetHash(doc));

  it('groups phase rules under the right evaluation phase', () => {
    expect(rb.phases.map((p) => p.label)).toEqual(['Phase 1', 'Phase 2']);
    const p1Target = rb.phases[0].rules.find((r) => r.key === 'profit_target');
    const p2Target = rb.phases[1].rules.find((r) => r.key === 'profit_target');
    expect(p1Target?.value).toContain('10%');
    expect(p2Target?.value).toContain('5%');
  });

  it('renders pct thresholds with the exact dollar equivalent', () => {
    const daily = rb.phases[0].rules.find((r) => r.key === 'max_daily_loss');
    expect(daily?.value).toBe('5% ($5,000)'); // 5% of $100,000
  });

  it('separates funded-scope rules', () => {
    expect(rb.funded.map((r) => r.key)).toContain('static_max_drawdown');
  });

  it('renders an absolute (futures) threshold as a dollar figure', () => {
    const futDoc = parseRuleSet({
      rules: [{ type: 'profit_target', scope: 'phase', phaseIndex: 0, target: { amount: 3000 } }],
    });
    const futProgram: ProgramInput = { ...program, assetClass: 'FUTURES' as AssetClass, accountSize: 50000 };
    const built = buildRulebookProgram(futProgram, futDoc, 1, 'h');
    expect(built.phases[0].rules[0].value).toBe('$3,000');
  });

  it('describes a trailing drawdown with basis and lock', () => {
    const trailDoc = parseRuleSet({
      rules: [
        {
          type: 'trailing_max_drawdown',
          scope: 'phase',
          phaseIndex: 0,
          trail: { amount: 2000 },
          basis: 'eod',
          lockAtInitial: true,
          lockBuffer: 0,
        },
      ],
    });
    const built = buildRulebookProgram({ ...program, accountSize: 50000 }, trailDoc, 1, 'h');
    const rule = built.phases[0].rules[0];
    expect(rule.label).toContain('end-of-day');
    expect(rule.help).toMatch(/Locks/i);
  });
});
