import { z } from 'zod';

/**
 * The typed rule-set document (honest-by-design core, brief §6.2). A RuleSet's `rulesJson` is an
 * array of rules; each rule has a `type`, a `scope` (per-phase or funded), an optional `phaseIndex`,
 * and typed `params`. Marketing `/rules`, the generated RULEBOOK, and (Phase 3) the evaluators all
 * derive from THIS schema — so marketing can never contradict the engine.
 *
 * Thresholds can be expressed as a percentage of the initial balance (FX convention) OR an absolute
 * dollar amount (futures convention). Evaluators (P3) convert to Decimal; these params are config.
 *
 * All numbers here are plain config values, NOT persisted money — see schema.prisma principle notes.
 */

export const RuleScope = z.enum(['phase', 'funded']);
export type RuleScope = z.infer<typeof RuleScope>;

// A threshold is either a percent (of initial) or an absolute amount (whole currency units).
const pctOrAmount = z
  .object({
    pct: z.number().positive().max(100).optional(),
    amount: z.number().positive().optional(),
  })
  .refine((v) => v.pct !== undefined || v.amount !== undefined, {
    message: 'threshold must specify either pct or amount',
  });

const base = z.object({
  scope: RuleScope.default('phase'),
  phaseIndex: z.number().int().nonnegative().optional(),
});

// ── Individual rule types ──

export const profitTargetRule = base.extend({
  type: z.literal('profit_target'),
  target: pctOrAmount, // closed balance ≥ initial + target
});

export const maxDailyLossRule = base.extend({
  type: z.literal('max_daily_loss'),
  limit: pctOrAmount,
  anchor: z.enum(['day_start_balance', 'max_balance_equity', 'session_start_balance']),
  // whether the % is of the initial balance or of the anchor value
  basis: z.enum(['initial', 'anchor']).default('initial'),
});

export const staticMaxDrawdownRule = base.extend({
  type: z.literal('static_max_drawdown'),
  drawdown: pctOrAmount, // floor = initial − drawdown
});

export const trailingMaxDrawdownRule = base.extend({
  type: z.literal('trailing_max_drawdown'),
  trail: pctOrAmount, // floor = watermark − trail
  basis: z.enum(['intraday', 'eod']), // watermark tracks intraday equity peaks or EOD balance
  lockAtInitial: z.boolean().default(false), // freeze floor once it reaches the lock target
  lockBuffer: z.number().default(0), // e.g. Topstep 0, Apex/MFFU +100 (in currency units)
});

export const consistencyRule = base.extend({
  type: z.literal('consistency'),
  maxBestDayPct: z.number().positive().max(100), // best_day / total ≤ this %
});

export const minTradingDaysRule = base.extend({
  type: z.literal('min_trading_days'),
  days: z.number().int().nonnegative(),
  requireProfitable: z.boolean().default(false),
  profitableThresholdPct: z.number().nonnegative().optional(), // e.g. day net ≥ 0.5% of initial
});

export const positionLimitRule = base.extend({
  type: z.literal('position_limit'),
  maxLots: z.number().positive().optional(), // FX
  maxContracts: z.number().positive().optional(), // futures (micros count 1/10)
  maxOpenPositions: z.number().int().positive().optional(),
});

export const newsBlackoutRule = base.extend({
  type: z.literal('news_blackout'),
  minutesBefore: z.number().int().nonnegative().default(2),
  minutesAfter: z.number().int().nonnegative().default(2),
  action: z.enum(['flag', 'block']).default('flag'),
});

export const weekendHoldingRule = base.extend({
  type: z.literal('weekend_holding'),
  allowed: z.boolean(),
});

export const flatByCloseRule = base.extend({
  type: z.literal('flat_by_close'),
  time: z.string().regex(/^\d{2}:\d{2}$/), // HH:MM in the program timezone
  tz: z.string(),
});

export const inactivityRule = base.extend({
  type: z.literal('inactivity'),
  days: z.number().int().positive(), // no fills for N days → expired
});

export const ruleSchema = z.discriminatedUnion('type', [
  profitTargetRule,
  maxDailyLossRule,
  staticMaxDrawdownRule,
  trailingMaxDrawdownRule,
  consistencyRule,
  minTradingDaysRule,
  positionLimitRule,
  newsBlackoutRule,
  weekendHoldingRule,
  flatByCloseRule,
  inactivityRule,
]);

export type Rule = z.infer<typeof ruleSchema>;
export type RuleType = Rule['type'];

/** A full rule-set document (the shape stored in RuleSet.rulesJson). */
export const ruleSetSchema = z.object({
  rules: z.array(ruleSchema).min(1),
});
export type RuleSetDoc = z.infer<typeof ruleSetSchema>;

/** Parse + validate a rule-set document (throws a ZodError on failure). */
export function parseRuleSet(input: unknown): RuleSetDoc {
  return ruleSetSchema.parse(input);
}
