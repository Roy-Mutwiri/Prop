import { Injectable, Logger, NotFoundException, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { EvalAccount, Program, ProgramPhase } from '@prisma/client';
import { PrismaService } from '../../common/prisma/prisma.service';
import { D, Decimal } from '../../common/money/decimal';
import { MarketDataService } from '../market-data/market-data.service';
import { TradingService, AccountSnapshot } from '../trading/trading.service';
import { parseRuleSet, RuleScope } from '../rules-engine/rule-set.schema';
import { EvalContext, evaluateRuleSet, RuleResult, RuleSetEvaluation } from '../rules-engine/evaluators';
import { dayKey } from '../rules-engine/day-boundary';
import { BreachService } from './breach.service';
import { LifecycleService } from './lifecycle.service';

const LOOP_MS = 1500;

export interface AccountObjectives {
  evalAccountId: string;
  status: string;
  scope: RuleScope;
  phaseIndex: number;
  phaseLabel: string;
  program: { slug: string; name: string; assetClass: string; accountSize: number; currency: string; profitSplitPct: number; dayBoundaryTz: string; dayBoundaryTime: string; ruleSetVersion: number };
  initial: number;
  balance: number;
  equity: number;
  floatingPnl: number;
  tradedDays: number;
  results: RuleResult[];
  targetEquity: number | null;
  dailyLossFloor: number | null;
  drawdownFloor: number | null;
  watermark: number;
  equityCurve: { t: number; equity: number }[];
  payout: { net: number; split: number; payable: number } | null;
  canPass: boolean;
}

interface ComputeResult {
  objectives: AccountObjectives;
  evaluation: RuleSetEvaluation;
  snapshot: AccountSnapshot;
  newWatermark: Decimal;
}

type EvalAccountFull = EvalAccount & { program: Program & { phases: ProgramPhase[] } };

@Injectable()
export class EvaluationService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger('Evaluation');
  private timer: NodeJS.Timeout | null = null;
  private running = false;

  constructor(
    private readonly prisma: PrismaService,
    private readonly trading: TradingService,
    private readonly market: MarketDataService,
    private readonly breach: BreachService,
    private readonly lifecycle: LifecycleService,
  ) {}

  onModuleInit(): void {
    this.timer = setInterval(() => void this.tick(), LOOP_MS);
    this.logger.log(`Rules loop started (~${LOOP_MS}ms)`);
  }
  onModuleDestroy(): void {
    if (this.timer) clearInterval(this.timer);
  }

  /** ~1 Hz enforcement loop: update intraday watermark, breach, phase-pass, expiry — for live accounts. */
  private async tick(): Promise<void> {
    if (this.running) return;
    this.running = true;
    try {
      const accounts = await this.prisma.evalAccount.findMany({ where: { status: { in: ['ACTIVE', 'FUNDED_ACTIVE'] } }, select: { id: true } });
      for (const { id } of accounts) {
        try {
          await this.enforce(id);
        } catch (e) {
          this.logger.warn(`enforce ${id}: ${(e as Error).message}`);
        }
      }
    } finally {
      this.running = false;
    }
  }

  /** Run a single enforcement pass for one account (also used by scenario tests). */
  async enforce(evalAccountId: string): Promise<void> {
    const res = await this.computeInternal(evalAccountId);
    if (!res) return;
    const { evaluation, snapshot, newWatermark, objectives } = res;

    // Persist a rising intraday watermark.
    const acc = await this.prisma.evalAccount.findUniqueOrThrow({ where: { id: evalAccountId } });
    if (newWatermark.gt(D(acc.watermark.toString()))) {
      await this.prisma.evalAccount.update({ where: { id: evalAccountId }, data: { watermark: newWatermark.toString() } });
    }

    if (evaluation.breach) {
      await this.breach.handleBreach({
        evalAccountId,
        userId: acc.userId,
        simAccountId: acc.simAccountId,
        ruleSetVersion: acc.ruleSetVersion,
        breach: evaluation.breach,
        snapshot,
      });
    } else if (evaluation.expiry) {
      await this.lifecycle.transition(evalAccountId, 'EXPIRED', 'inactivity expiry');
    } else if (evaluation.canPass) {
      await this.lifecycle.passPhase(evalAccountId, { objectives: objectives.results, at: snapshot.equity } as object);
    }
  }

  /** Public: full objectives for the dashboard (also opportunistically persists a rising watermark). */
  async computeObjectives(userId: string, evalAccountId: string): Promise<AccountObjectives> {
    const acc = await this.prisma.evalAccount.findUnique({ where: { id: evalAccountId }, include: { program: { include: { phases: { orderBy: { index: 'asc' } } } } } });
    if (!acc || acc.userId !== userId) {
      throw new NotFoundException({ code: 'eval_account_not_found', message: 'Eval account not found.' });
    }
    const res = await this.computeInternal(evalAccountId, acc);
    if (!res) throw new Error('Could not evaluate account.');
    if (res.newWatermark.gt(D(acc.watermark.toString()))) {
      await this.prisma.evalAccount.update({ where: { id: evalAccountId }, data: { watermark: res.newWatermark.toString() } });
    }
    return res.objectives;
  }

  private async computeInternal(evalAccountId: string, preloaded?: EvalAccountFull): Promise<ComputeResult | null> {
    const acc = preloaded ?? (await this.prisma.evalAccount.findUnique({ where: { id: evalAccountId }, include: { program: { include: { phases: { orderBy: { index: 'asc' } } } } } }));
    if (!acc || !acc.simAccountId) return null;

    const rs = await this.prisma.ruleSet.findUnique({ where: { programId_version: { programId: acc.programId, version: acc.ruleSetVersion } } });
    if (!rs) return null;
    const doc = parseRuleSet(rs.rulesJson);

    const snapshot = await this.trading.snapshot(acc.userId, acc.simAccountId);
    const initial = D(acc.program.accountSize.toString());
    const balance = D(snapshot.balance);
    const equity = D(snapshot.equity);
    const scope: RuleScope = acc.status === 'FUNDED_ACTIVE' ? 'funded' : 'phase';

    // Per-day stats from trades (grouped by the program's trading-day boundary).
    const tz = acc.program.dayBoundaryTz;
    const bt = acc.program.dayBoundaryTime;
    const trades = await this.prisma.trade.findMany({ where: { accountId: acc.simAccountId }, orderBy: { executedAt: 'asc' } });
    const dayPnl = new Map<string, Decimal>();
    const dayTraded = new Set<string>();
    let lastTradeAt: number | null = null;
    for (const t of trades) {
      const key = dayKey(t.executedAt.getTime(), tz, bt);
      dayTraded.add(key);
      dayPnl.set(key, (dayPnl.get(key) ?? D(0)).plus(D(t.pnl.toString())));
      lastTradeAt = t.executedAt.getTime();
    }
    const perDayPnl = [...dayPnl.values()];
    const bestDayProfit = perDayPnl.reduce((m, v) => Decimal.max(m, v), D(0));
    const totalProfit = balance.minus(initial);

    // profitable-day threshold from the applicable min_trading_days rule.
    const minDaysRule = doc.rules.find((r) => r.type === 'min_trading_days' && r.scope === scope && (scope === 'funded' || r.phaseIndex === undefined || r.phaseIndex === acc.phaseIndex));
    const profThresholdPct = minDaysRule && minDaysRule.type === 'min_trading_days' ? (minDaysRule.profitableThresholdPct ?? 0) : 0;
    const profThreshold = initial.mul(profThresholdPct).div(100);
    const profitableDays = perDayPnl.filter((v) => v.gte(profThreshold) && v.gt(0)).length;

    // Open exposure (micros count 1/10 toward the futures contract limit).
    let openLots = D(0);
    let openContracts = D(0);
    for (const p of snapshot.positions) {
      const inst = this.market.getInstrument(p.symbol);
      if (inst && inst.category === 'FUTURES') openContracts = openContracts.plus(D(p.lots).mul(inst.microOfSymbol ? '0.1' : '1'));
      else openLots = openLots.plus(D(p.lots));
    }

    // Intraday watermark: peak equity (only rises here; EOD trailing is advanced by the snapshot job).
    const trailing = doc.rules.find((r) => r.type === 'trailing_max_drawdown' && r.scope === scope && (scope === 'funded' || r.phaseIndex === undefined || r.phaseIndex === acc.phaseIndex));
    const storedWm = D(acc.watermark.toString());
    const newWatermark = trailing && trailing.type === 'trailing_max_drawdown' && trailing.basis === 'intraday' ? Decimal.max(storedWm, equity) : storedWm;

    const ctx: EvalContext = {
      initial,
      balance,
      equity,
      dayAnchorBalance: D(acc.dayAnchorBalance.toString()),
      dayAnchorEquity: D(acc.dayAnchorEquity.toString()),
      watermark: newWatermark,
      openPositions: snapshot.positions.length,
      openLots,
      openContracts,
      tradedDays: dayTraded.size,
      profitableDays,
      bestDayProfit,
      totalProfit,
      perDayPnl,
      minutesSinceLastTrade: lastTradeAt === null ? null : (Date.now() - lastTradeAt) / 60000,
    };

    const evaluation = evaluateRuleSet(doc.rules, ctx, scope, acc.phaseIndex);

    // Equity curve for the Objectives Instrument: daily snapshots + the live point.
    const snaps = await this.prisma.dailySnapshot.findMany({ where: { evalAccountId }, orderBy: { boundaryDate: 'asc' }, take: 60 });
    const equityCurve = [
      { t: acc.createdAt.getTime(), equity: Number(acc.program.accountSize) },
      ...snaps.map((s) => ({ t: s.boundaryDate.getTime(), equity: Number(s.equity) })),
      { t: Date.now(), equity: snapshot.equity },
    ];

    const phase = acc.program.phases.find((p) => p.index === acc.phaseIndex);
    const targetRes = evaluation.results.find((r) => r.kind === 'target');
    const dailyRes = evaluation.results.find((r) => r.kind === 'daily_loss');
    const ddRes = evaluation.results.find((r) => r.kind === 'max_drawdown');
    const net = balance.minus(initial);
    const payout = scope === 'funded' && net.gt(0)
      ? { net: net.toDecimalPlaces(2).toNumber(), split: acc.program.profitSplitPct, payable: net.mul(acc.program.profitSplitPct).div(100).toDecimalPlaces(2).toNumber() }
      : null;

    const objectives: AccountObjectives = {
      evalAccountId,
      status: acc.status,
      scope,
      phaseIndex: acc.phaseIndex,
      phaseLabel: phase?.label ?? `Phase ${acc.phaseIndex + 1}`,
      program: {
        slug: acc.program.slug,
        name: acc.program.name,
        assetClass: acc.program.assetClass,
        accountSize: Number(acc.program.accountSize),
        currency: acc.program.currency,
        profitSplitPct: acc.program.profitSplitPct,
        dayBoundaryTz: tz,
        dayBoundaryTime: bt,
        ruleSetVersion: acc.ruleSetVersion,
      },
      initial: initial.toNumber(),
      balance: snapshot.balance,
      equity: snapshot.equity,
      floatingPnl: snapshot.floatingPnl,
      tradedDays: dayTraded.size,
      results: evaluation.results,
      targetEquity: targetRes ? initial.toNumber() + targetRes.threshold : null,
      dailyLossFloor: dailyRes?.floor ?? null,
      drawdownFloor: ddRes?.floor ?? null,
      watermark: newWatermark.toNumber(),
      equityCurve,
      payout,
      canPass: evaluation.canPass,
    };

    return { objectives, evaluation, snapshot, newWatermark };
  }
}
