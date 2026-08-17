import { Injectable, Logger } from '@nestjs/common';
import { PrismaService } from '../../common/prisma/prisma.service';
import { AuditService } from '../audit/audit.service';
import { TradingService, AccountSnapshot } from '../trading/trading.service';
import { LifecycleService } from './lifecycle.service';
import { RuleSetEvaluation } from '../rules-engine/evaluators';

export interface BreachInput {
  evalAccountId: string;
  userId: string;
  simAccountId: string | null;
  ruleSetVersion: number;
  breach: NonNullable<RuleSetEvaluation['breach']>;
  snapshot: AccountSnapshot; // captured BEFORE closing — the equity/positions at breach time
}

/**
 * Breach service — the anti-opaque guarantee (brief §6.3). On breach it captures the full evidence
 * BEFORE anything changes, writes an IMMUTABLE breach_record (DB trigger blocks edits/deletes),
 * transitions the account to BREACHED, closes all open sim positions at market, and locks the sim
 * account. The trader sees the exact rule, threshold, observed value, equity, and open positions.
 */
@Injectable()
export class BreachService {
  private readonly logger = new Logger('Breach');

  constructor(
    private readonly prisma: PrismaService,
    private readonly trading: TradingService,
    private readonly lifecycle: LifecycleService,
    private readonly audit: AuditService,
  ) {}

  async handleBreach(input: BreachInput): Promise<void> {
    const { evalAccountId, userId, simAccountId, breach, snapshot } = input;
    // Guard: only act once (the account leaves ACTIVE/FUNDED_ACTIVE after this).
    const acc = await this.prisma.evalAccount.findUnique({ where: { id: evalAccountId } });
    if (!acc || (acc.status !== 'ACTIVE' && acc.status !== 'FUNDED_ACTIVE')) return;

    // 1) Immutable evidence, captured pre-close.
    await this.prisma.breachRecord.create({
      data: {
        evalAccountId,
        ruleType: breach.ruleType,
        threshold: breach.threshold,
        observedValue: breach.observed,
        equitySnapshot: snapshot.equity,
        openPositions: snapshot.positions as unknown as object,
        evidence: {
          kind: breach.kind,
          floor: breach.floor ?? null,
          balance: snapshot.balance,
          equity: snapshot.equity,
          ruleSetVersion: input.ruleSetVersion,
          note: `Equity ${snapshot.equity} breached the ${breach.kind} limit (threshold ${breach.threshold}, observed ${breach.observed}).`,
        },
      },
    });

    // 2) Close all open positions at market (realizes floating into the sim balance) while still ACTIVE.
    for (const p of snapshot.positions) {
      try {
        await this.trading.closePosition(userId, snapshot.accountId, p.id, undefined, 'breach');
      } catch (e) {
        this.logger.warn(`breach close ${p.id}: ${(e as Error).message}`);
      }
    }

    // 3) Lock the sim account and transition the eval account.
    if (simAccountId) await this.prisma.tradingAccount.update({ where: { id: simAccountId }, data: { status: 'READONLY' } });
    await this.lifecycle.transition(
      evalAccountId,
      'BREACHED',
      `${breach.ruleType} breached — equity ${snapshot.equity} below limit (threshold ${breach.threshold}).`,
    );
    await this.audit.write({ action: 'eval.breach', targetType: 'eval_account', targetId: evalAccountId, metadata: { rule: breach.ruleType, ...breach } });
    this.logger.log(`Eval ${evalAccountId} BREACHED (${breach.ruleType})`);
  }
}
