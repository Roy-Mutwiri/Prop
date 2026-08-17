import { BadRequestException, Injectable, Logger, NotFoundException } from '@nestjs/common';
import { EvalAccountStatus, Prisma } from '@prisma/client';
import { PrismaService } from '../../common/prisma/prisma.service';
import { AuditService } from '../audit/audit.service';

/**
 * The eval-account lifecycle state machine (brief §6.1). Every transition is an event with actor +
 * reason (EvalAccountEvent), audit-logged, and notifies the trader. Also owns provisioning and
 * phase-pass (which resets the sim account for the next phase / funded stage). Sim balances are game
 * state — resets touch the sim account's balance column, never the ledger.
 */

const ALLOWED: Record<EvalAccountStatus, EvalAccountStatus[]> = {
  PURCHASED: ['PROVISIONING', 'REFUNDED', 'CLOSED'],
  PROVISIONING: ['ACTIVE', 'REFUNDED', 'CLOSED'],
  ACTIVE: ['PHASE_PASSED', 'BREACHED', 'EXPIRED', 'REFUNDED', 'CLOSED'],
  PHASE_PASSED: ['ACTIVE', 'FUNDED_PROVISIONING', 'CLOSED'],
  FUNDED_PROVISIONING: ['FUNDED_ACTIVE', 'CLOSED'],
  FUNDED_ACTIVE: ['PAYOUT_REQUESTED', 'BREACHED', 'EXPIRED', 'CLOSED'],
  PAYOUT_REQUESTED: ['FUNDED_ACTIVE', 'CLOSED'],
  BREACHED: ['ACTIVE'], // only via a dual-approval override (admin)
  EXPIRED: [],
  REFUNDED: [],
  CLOSED: [],
};

@Injectable()
export class LifecycleService {
  private readonly logger = new Logger('Lifecycle');

  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  /** Validate + apply a state transition, recording the event, audit log, and a notification. */
  async transition(
    evalAccountId: string,
    to: EvalAccountStatus,
    reason: string,
    actorId?: string,
    tx?: Prisma.TransactionClient,
    metadata?: Prisma.InputJsonValue,
  ): Promise<void> {
    const client = tx ?? this.prisma;
    const acc = await client.evalAccount.findUnique({ where: { id: evalAccountId } });
    if (!acc) throw new NotFoundException({ code: 'eval_account_not_found', message: 'Eval account not found.' });
    if (acc.status === to) return; // idempotent
    if (!ALLOWED[acc.status].includes(to)) {
      throw new BadRequestException({ code: 'invalid_transition', message: `Cannot move ${acc.status} → ${to}.` });
    }
    await client.evalAccount.update({ where: { id: evalAccountId }, data: { status: to } });
    await client.evalAccountEvent.create({
      data: { evalAccountId, fromStatus: acc.status, toStatus: to, actorId: actorId ?? null, reason, metadata: metadata ?? undefined },
    });
    await client.notification.create({
      data: { userId: acc.userId, title: this.notifyTitle(to), body: reason },
    });
    await this.audit.write({ actorId, action: `eval.transition.${to.toLowerCase()}`, targetType: 'eval_account', targetId: evalAccountId, metadata: { from: acc.status, reason } });
  }

  private notifyTitle(to: EvalAccountStatus): string {
    switch (to) {
      case 'ACTIVE': return 'Your account is active';
      case 'PHASE_PASSED': return 'Phase passed';
      case 'FUNDED_ACTIVE': return 'You are funded';
      case 'BREACHED': return 'Account breached';
      case 'EXPIRED': return 'Account expired';
      default: return 'Account update';
    }
  }

  /**
   * Provision a new eval account: create the sim venue account at the program's size, pin the latest
   * published rule-set version, seed the watermark/day-anchors, and activate. Used by the demo seed and
   * by checkout (Phase 4). Pass `opts.tx` to run inside an existing transaction (so provisioning is
   * atomic with the payment-confirm write and therefore idempotent); pass `opts.purchaseId` to link it.
   */
  async provision(userId: string, programId: string, opts: { actorId?: string; purchaseId?: string; tx?: Prisma.TransactionClient } = {}): Promise<string> {
    const program = await this.prisma.program.findUnique({ where: { id: programId } });
    if (!program) throw new NotFoundException({ code: 'program_not_found', message: 'Program not found.' });
    const rs = await this.prisma.ruleSet.findFirst({ where: { programId }, orderBy: { version: 'desc' } });
    if (!rs) throw new BadRequestException({ code: 'no_ruleset', message: 'Program has no published rule-set.' });

    const run = async (tx: Prisma.TransactionClient): Promise<string> => {
      const size = program.accountSize;
      const sim = await tx.tradingAccount.create({
        data: { userId, currency: program.currency, startingBalance: size, balance: size },
      });
      const evalAcc = await tx.evalAccount.create({
        data: {
          userId,
          programId,
          ruleSetVersion: rs.version,
          phaseIndex: 0,
          status: 'PROVISIONING',
          platform: 'INTERNAL',
          simAccountId: sim.id,
          platformLogin: String(sim.login),
          platformServer: 'AURUM-SIM',
          purchaseId: opts.purchaseId ?? null,
          watermark: size,
          dayAnchorBalance: size,
          dayAnchorEquity: size,
          events: { create: [{ toStatus: 'PURCHASED', reason: 'provisioned' }] },
        },
      });
      await this.transition(evalAcc.id, 'PROVISIONING', 'provisioning', opts.actorId, tx);
      await this.transition(evalAcc.id, 'ACTIVE', 'account ready', opts.actorId, tx);
      return evalAcc.id;
    };

    return opts.tx ? run(opts.tx) : this.prisma.$transaction(run);
  }

  /**
   * Record a phase pass and advance: to the next evaluation phase (reset sim account) or to funded.
   * Resets the sim account (balance → next stage's starting balance, close open positions, reset
   * watermark/anchors) — game state only, no ledger.
   */
  async passPhase(evalAccountId: string, details: Prisma.InputJsonValue): Promise<void> {
    const acc = await this.prisma.evalAccount.findUniqueOrThrow({
      where: { id: evalAccountId },
      include: { program: { include: { phases: { orderBy: { index: 'asc' } } } } },
    });
    if (acc.status !== 'ACTIVE') return; // only from an active evaluation phase
    const nextPhase = acc.program.phases.find((p) => p.index === acc.phaseIndex + 1);
    const size = acc.program.accountSize;

    await this.prisma.$transaction(async (tx) => {
      await tx.phaseResult.create({ data: { evalAccountId, phaseIndex: acc.phaseIndex, outcome: 'PASSED', detailsJson: details } });
      await this.transition(evalAccountId, 'PHASE_PASSED', `phase ${acc.phaseIndex + 1} passed`, undefined, tx);

      // Reset the sim account for the next stage.
      if (acc.simAccountId) {
        await tx.position.updateMany({ where: { accountId: acc.simAccountId, status: 'OPEN' }, data: { status: 'CLOSED', closedAt: new Date() } });
        await tx.tradingAccount.update({ where: { id: acc.simAccountId }, data: { balance: size, startingBalance: size, status: 'ACTIVE' } });
      }
      await tx.evalAccount.update({ where: { id: evalAccountId }, data: { watermark: size, dayAnchorBalance: size, dayAnchorEquity: size } });

      if (nextPhase && nextPhase.kind === 'FUNDED') {
        await this.transition(evalAccountId, 'FUNDED_PROVISIONING', 'funding', undefined, tx);
        await this.transition(evalAccountId, 'FUNDED_ACTIVE', 'funded account ready', undefined, tx);
        await tx.certificate.create({ data: { userId: acc.userId, evalAccountId, type: 'FUNDED', detailsJson: details } });
      } else {
        // Advance to the next evaluation phase.
        await tx.evalAccount.update({ where: { id: evalAccountId }, data: { phaseIndex: acc.phaseIndex + 1 } });
        await this.transition(evalAccountId, 'ACTIVE', `phase ${acc.phaseIndex + 2} started`, undefined, tx);
        await tx.certificate.create({ data: { userId: acc.userId, evalAccountId, type: 'PHASE_PASS', detailsJson: details } });
      }
    });
    this.logger.log(`Eval ${evalAccountId} passed phase ${acc.phaseIndex}`);
  }
}
