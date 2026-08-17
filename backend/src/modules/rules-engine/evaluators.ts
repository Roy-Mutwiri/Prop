import { D, Decimal } from '../../common/money/decimal';
import { Rule, RuleScope } from './rule-set.schema';
import { staticFloor, trailingFloor } from './watermark';

/**
 * Pure rule evaluators (Decimal, no DB). The stateful EvaluationService assembles an EvalContext from
 * the account + pinned rule-set + the trading snapshot, calls these, and acts on the result. Every
 * function here is independently property-tested (evaluators.spec.ts) against a straight-line reference.
 * See docs/OPERATIONS_NOTES.md Part 2 for the semantics.
 */

export interface EvalContext {
  initial: Decimal; // program account size
  balance: Decimal; // CLOSED sim balance (game state)
  equity: Decimal; // balance + floating
  dayAnchorBalance: Decimal; // this day's start balance
  dayAnchorEquity: Decimal; // this day's start equity
  watermark: Decimal; // running peak for trailing DD (caller maintains per basis)
  openPositions: number;
  openLots: Decimal; // FX
  openContracts: Decimal; // futures, micros weighted 1/10
  tradedDays: number;
  profitableDays: number;
  bestDayProfit: Decimal; // largest single-day realized profit
  totalProfit: Decimal; // balance − initial (closed)
  perDayPnl: Decimal[]; // realized P&L per trading day
  minutesSinceLastTrade: number | null; // null = never traded
}

export type RuleKind =
  | 'target'
  | 'daily_loss'
  | 'max_drawdown'
  | 'consistency'
  | 'min_days'
  | 'position_limit'
  | 'news'
  | 'weekend'
  | 'flat_by_close'
  | 'inactivity';

export interface RuleResult {
  key: string; // rule type
  kind: RuleKind;
  label: string;
  satisfied: boolean | null; // pass-objective status (null = N/A / informational)
  breached: boolean; // a hard breach (fails the account)
  observed: number; // the live figure (e.g. loss used, profit so far)
  threshold: number; // the limit / target
  remaining: number; // headroom or profit-still-needed
  floor?: number; // equity floor for loss rules (for the Objectives Instrument)
  locked?: boolean; // trailing DD floor locked at initial
  detail?: string;
}

export interface RuleSetEvaluation {
  results: RuleResult[];
  breach?: { ruleType: string; kind: RuleKind; threshold: number; observed: number; floor?: number };
  forcedFlat: boolean;
  expiry: boolean;
  canPass: boolean; // target + min-days + no consistency violation (evaluation phases only)
}

const n = (d: Decimal): number => d.toDecimalPlaces(2).toNumber();

/** Resolve a pct-or-amount threshold to an absolute Decimal, pct taken of `base`. */
function resolveAmount(t: { pct?: number; amount?: number }, base: Decimal): Decimal {
  if (t.amount !== undefined) return D(t.amount);
  return base.mul(t.pct ?? 0).div(100);
}

/** Evaluate one rule against the context. */
export function evaluateRule(rule: Rule, ctx: EvalContext): RuleResult {
  switch (rule.type) {
    case 'profit_target': {
      const target = ctx.initial.plus(resolveAmount(rule.target, ctx.initial));
      const need = target.minus(ctx.balance);
      return {
        key: rule.type,
        kind: 'target',
        label: 'Profit target',
        satisfied: ctx.balance.gte(target),
        breached: false,
        observed: n(ctx.balance.minus(ctx.initial)),
        threshold: n(target.minus(ctx.initial)),
        remaining: n(Decimal.max(need, D(0))),
        detail: 'Reached on closed balance.',
      };
    }
    case 'max_daily_loss': {
      const anchor =
        rule.anchor === 'max_balance_equity' ? Decimal.max(ctx.dayAnchorBalance, ctx.dayAnchorEquity) : ctx.dayAnchorBalance;
      const base = rule.basis === 'anchor' ? anchor : ctx.initial;
      const limit = resolveAmount(rule.limit, base);
      const floor = anchor.minus(limit);
      const used = anchor.minus(ctx.equity); // loss used today
      const breached = ctx.equity.lt(floor);
      return {
        key: rule.type,
        kind: 'daily_loss',
        label: 'Max daily loss',
        satisfied: !breached,
        breached,
        observed: n(Decimal.max(used, D(0))),
        threshold: n(limit),
        remaining: n(ctx.equity.minus(floor)),
        floor: n(floor),
      };
    }
    case 'static_max_drawdown': {
      const dd = resolveAmount(rule.drawdown, ctx.initial);
      const floor = staticFloor(ctx.initial, dd);
      const breached = ctx.equity.lt(floor);
      return {
        key: rule.type,
        kind: 'max_drawdown',
        label: 'Max drawdown (static)',
        satisfied: !breached,
        breached,
        observed: n(ctx.initial.minus(ctx.equity)),
        threshold: n(dd),
        remaining: n(ctx.equity.minus(floor)),
        floor: n(floor),
      };
    }
    case 'trailing_max_drawdown': {
      const trail = resolveAmount(rule.trail, ctx.initial);
      const floor = trailingFloor(ctx.watermark, trail, rule.lockAtInitial, D(rule.lockBuffer), ctx.initial);
      const locked = rule.lockAtInitial && ctx.watermark.minus(trail).gte(ctx.initial.plus(rule.lockBuffer));
      const breached = ctx.equity.lt(floor);
      return {
        key: rule.type,
        kind: 'max_drawdown',
        label: `Max drawdown (trailing, ${rule.basis === 'eod' ? 'EOD' : 'intraday'})`,
        satisfied: !breached,
        breached,
        observed: n(ctx.watermark.minus(ctx.equity)),
        threshold: n(trail),
        remaining: n(ctx.equity.minus(floor)),
        floor: n(floor),
        locked,
      };
    }
    case 'consistency': {
      if (ctx.totalProfit.lte(0)) {
        return { key: rule.type, kind: 'consistency', label: 'Consistency', satisfied: null, breached: false, observed: 0, threshold: rule.maxBestDayPct, remaining: 0, detail: 'Applies once you are in profit.' };
      }
      const pct = ctx.bestDayProfit.div(ctx.totalProfit).mul(100);
      const satisfied = pct.lte(rule.maxBestDayPct);
      // total profit required so best_day/total ≤ cap: total ≥ bestDay / (cap/100)
      const required = ctx.bestDayProfit.div(D(rule.maxBestDayPct).div(100));
      const remaining = Decimal.max(required.minus(ctx.totalProfit), D(0));
      return {
        key: rule.type,
        kind: 'consistency',
        label: 'Consistency',
        satisfied,
        breached: false,
        observed: n(pct),
        threshold: rule.maxBestDayPct,
        remaining: n(remaining),
        detail: satisfied ? undefined : `Earn $${n(remaining)} more profit on other days.`,
      };
    }
    case 'min_trading_days': {
      const done = rule.requireProfitable ? ctx.profitableDays : ctx.tradedDays;
      return {
        key: rule.type,
        kind: 'min_days',
        label: 'Minimum trading days',
        satisfied: done >= rule.days,
        breached: false,
        observed: done,
        threshold: rule.days,
        remaining: Math.max(rule.days - done, 0),
        detail: rule.requireProfitable ? 'Profitable days' : undefined,
      };
    }
    case 'position_limit': {
      const overLots = rule.maxLots !== undefined && ctx.openLots.gt(rule.maxLots);
      const overContracts = rule.maxContracts !== undefined && ctx.openContracts.gt(rule.maxContracts);
      const overCount = rule.maxOpenPositions !== undefined && ctx.openPositions > rule.maxOpenPositions;
      const breached = overLots || overContracts || overCount;
      const threshold = rule.maxContracts ?? rule.maxLots ?? rule.maxOpenPositions ?? 0;
      const observed = rule.maxContracts !== undefined ? ctx.openContracts.toNumber() : rule.maxLots !== undefined ? ctx.openLots.toNumber() : ctx.openPositions;
      return { key: rule.type, kind: 'position_limit', label: 'Position limit', satisfied: !breached, breached, observed, threshold, remaining: Math.max(threshold - observed, 0) };
    }
    case 'inactivity': {
      const days = ctx.minutesSinceLastTrade === null ? 0 : ctx.minutesSinceLastTrade / 1440;
      return { key: rule.type, kind: 'inactivity', label: 'Inactivity', satisfied: null, breached: false, observed: Math.floor(days), threshold: rule.days, remaining: Math.max(rule.days - Math.floor(days), 0) };
    }
    case 'news_blackout':
      return { key: rule.type, kind: 'news', label: 'News restriction', satisfied: null, breached: false, observed: 0, threshold: 0, remaining: 0, detail: `No new trades ${rule.minutesBefore}m before / ${rule.minutesAfter}m after high-impact news.` };
    case 'weekend_holding':
      return { key: rule.type, kind: 'weekend', label: 'Weekend holding', satisfied: null, breached: false, observed: 0, threshold: 0, remaining: 0, detail: rule.allowed ? 'Allowed' : 'Positions auto-close before the weekend.' };
    case 'flat_by_close':
      return { key: rule.type, kind: 'flat_by_close', label: 'Flat by close', satisfied: null, breached: false, observed: 0, threshold: 0, remaining: 0, detail: `Positions auto-close at ${rule.time} ${rule.tz}.` };
  }
}

/** Evaluate the rules applicable to a scope/phase. Returns results, any breach, and pass eligibility. */
export function evaluateRuleSet(rules: Rule[], ctx: EvalContext, scope: RuleScope, phaseIndex: number): RuleSetEvaluation {
  const applicable = rules.filter(
    (r) => r.scope === scope && (scope === 'funded' || r.phaseIndex === undefined || r.phaseIndex === phaseIndex),
  );
  const results = applicable.map((r) => evaluateRule(r, ctx));

  // First hard breach (deterministic order: as declared).
  const breachHit = results.find((r) => r.breached);
  const breach = breachHit
    ? { ruleType: breachHit.key, kind: breachHit.kind, threshold: breachHit.threshold, observed: breachHit.observed, floor: breachHit.floor }
    : undefined;

  const inactivity = applicable.find((r) => r.type === 'inactivity');
  const expiry =
    !!inactivity && inactivity.type === 'inactivity' && ctx.minutesSinceLastTrade !== null && ctx.minutesSinceLastTrade > inactivity.days * 1440;

  // Pass eligibility (evaluation phases): target satisfied, min-days satisfied, consistency not violated.
  const target = results.find((r) => r.kind === 'target');
  const minDays = results.find((r) => r.kind === 'min_days');
  const consistency = results.find((r) => r.kind === 'consistency');
  const canPass =
    scope === 'phase' &&
    !!target?.satisfied &&
    (minDays ? minDays.satisfied === true : true) &&
    (consistency ? consistency.satisfied !== false : true);

  return { results, breach, forcedFlat: false, expiry, canPass };
}
