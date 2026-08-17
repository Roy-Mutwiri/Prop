import { BadRequestException, ForbiddenException, Injectable, Logger, NotFoundException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PaymentMethod, Prisma } from '@prisma/client';
import { PrismaService } from '../../common/prisma/prisma.service';
import { money } from '../../common/money/decimal';
import { LedgerService, JournalLineInput } from '../ledger/ledger.service';
import { AuditService } from '../audit/audit.service';
import { LifecycleService } from '../evaluations/lifecycle.service';
import { EvaluationService } from '../evaluations/evaluation.service';
import { PayoutRail, selectRail } from './b2c.provider';

export interface Eligibility {
  eligible: boolean;
  netProfitMinor: number;
  splitPct: number;
  payableMinor: number;
  minimumMinor: number;
  currency: string;
  reasons: string[];
}

@Injectable()
export class PayoutService {
  private readonly logger = new Logger('Payout');
  private readonly rail: PayoutRail;
  private readonly rate: number;
  private readonly minimumMinor: number;

  constructor(
    private readonly prisma: PrismaService,
    private readonly config: ConfigService,
    private readonly ledger: LedgerService,
    private readonly audit: AuditService,
    private readonly lifecycle: LifecycleService,
    private readonly evaluation: EvaluationService,
  ) {
    this.rail = selectRail(config);
    this.rate = config.get<number>('USD_KES_RATE', 130);
    this.minimumMinor = Math.round(config.get<number>('MIN_PAYOUT_USD', 50) * 100);
    this.logger.log(`Payout rail: ${this.rail.name}`);
  }

  /** Payout eligibility from sim state (funded accounts only). Reuses the objectives computation. */
  async eligibility(userId: string, evalAccountId: string): Promise<Eligibility> {
    const o = await this.evaluation.computeObjectives(userId, evalAccountId);
    const reasons: string[] = [];
    if (o.scope !== 'funded') reasons.push('Account is not funded yet.');
    const net = o.payout?.net ?? 0;
    const payableMinor = Math.round((o.payout?.payable ?? 0) * 100);
    const netProfitMinor = Math.round(net * 100);
    if (net <= 0) reasons.push('No withdrawable profit yet.');
    if (payableMinor < this.minimumMinor && net > 0) reasons.push(`Below the ${money(this.minimumMinor / 100).toString()} minimum.`);
    const consistency = o.results.find((r) => r.kind === 'consistency');
    if (consistency && consistency.satisfied === false) reasons.push(consistency.detail ?? 'Consistency rule not met.');
    return {
      eligible: reasons.length === 0,
      netProfitMinor,
      splitPct: o.payout?.split ?? o.program.profitSplitPct,
      payableMinor,
      minimumMinor: this.minimumMinor,
      currency: o.program.currency,
      reasons,
    };
  }

  /** Trader requests a payout → REQUESTED, gated to KYC_REQUIRED or UNDER_REVIEW. */
  async request(userId: string, evalAccountId: string, method: PaymentMethod, destination: string) {
    const el = await this.eligibility(userId, evalAccountId);
    if (!el.eligible) throw new BadRequestException({ code: 'not_eligible', message: el.reasons.join(' ') });
    const kyc = await this.prisma.kycProfile.findUnique({ where: { userId } });
    const gated = kyc?.status === 'APPROVED' ? 'UNDER_REVIEW' : 'KYC_REQUIRED';

    const payout = await this.prisma.payout.create({
      data: {
        userId, evalAccountId, method, status: gated,
        netProfitMinor: el.netProfitMinor, splitPct: el.splitPct, payableMinor: el.payableMinor, currency: el.currency,
        destination: maskDestination(destination), requestedBy: userId,
      },
    });
    await this.lifecycle.transition(evalAccountId, 'PAYOUT_REQUESTED', 'payout requested', userId);
    await this.audit.write({ actorId: userId, action: 'payout.request', targetId: payout.id, metadata: { payableMinor: el.payableMinor, gated } });
    return { payoutId: payout.id, status: gated };
  }

  /** When a user's KYC is approved, release any payouts waiting on it. */
  async onKycApproved(userId: string): Promise<void> {
    await this.prisma.payout.updateMany({ where: { userId, status: 'KYC_REQUIRED' }, data: { status: 'UNDER_REVIEW' } });
  }

  /** The balanced lines that `approve` will post (for the maker-checker preview). */
  approvalLines(payableMinor: number): JournalLineInput[] {
    const usd = money(payableMinor / 100, 10).toString();
    return [
      { code: 'expense:trader_payouts', debit: usd },
      { code: 'liability:trader_payout_payable', credit: usd },
    ];
  }

  async ledgerPreview(payoutId: string) {
    const p = await this.load(payoutId);
    return { description: `Payout ${p.id} approval`, lines: this.approvalLines(p.payableMinor) };
  }

  /** Maker (PAYMENTS) prepares the release. */
  async prepare(payoutId: string, staffId: string) {
    const p = await this.load(payoutId);
    if (p.status !== 'UNDER_REVIEW') throw new BadRequestException({ code: 'bad_state', message: 'Payout is not under review.' });
    await this.prisma.payout.update({ where: { id: payoutId }, data: { preparedBy: staffId } });
    await this.audit.write({ actorId: staffId, action: 'payout.prepare', targetId: payoutId });
    return { ok: true };
  }

  /** Checker (COMPLIANCE) releases — must differ from the preparer + KYC approved. Posts the liability. */
  async approve(payoutId: string, staffId: string) {
    const p = await this.load(payoutId);
    if (p.status !== 'UNDER_REVIEW') throw new BadRequestException({ code: 'bad_state', message: 'Payout is not under review.' });
    if (!p.preparedBy) throw new BadRequestException({ code: 'not_prepared', message: 'Payout must be prepared by payments first.' });
    if (p.preparedBy === staffId) throw new ForbiddenException({ code: 'two_person', message: 'The approver must be a different person from the preparer.' });
    const kyc = await this.prisma.kycProfile.findUnique({ where: { userId: p.userId } });
    if (kyc?.status !== 'APPROVED') throw new BadRequestException({ code: 'kyc_required', message: 'KYC is not approved.' });

    await this.prisma.$transaction(async (tx) => {
      await tx.payout.update({ where: { id: payoutId }, data: { status: 'APPROVED', approvedBy: staffId } });
      await this.ledger.post({ description: `Payout ${payoutId} approved`, reference: `payout:${payoutId}`, lines: this.approvalLines(p.payableMinor) }, tx);
    });
    await this.audit.write({ actorId: staffId, action: 'payout.approve', targetId: payoutId, metadata: { payableMinor: p.payableMinor } });
    return { ok: true };
  }

  /** Execute the payout rail (PAYMENTS/PAYOUTS). Simulated rail self-confirms shortly after. */
  async execute(payoutId: string, staffId: string) {
    const p = await this.load(payoutId);
    if (p.status !== 'APPROVED') throw new BadRequestException({ code: 'bad_state', message: 'Payout is not approved.' });
    const amountKes = Math.max(1, Math.round((p.payableMinor / 100) * this.rate));
    const init = await this.rail.initiatePayout({ payoutId, amountKes, phone: p.destination ?? '' });
    await this.prisma.payout.update({ where: { id: payoutId }, data: { status: 'PROCESSING', processedBy: staffId, providerRef: init.providerRef } });
    await this.audit.write({ actorId: staffId, action: 'payout.execute', targetId: payoutId });
    if (this.rail.simulated) {
      setTimeout(() => void this.handleRailResult(init.providerRef, true).catch((e) => this.logger.warn(`b2c result: ${(e as Error).message}`)), 2000);
    }
    return { ok: true, status: 'PROCESSING' };
  }

  /** Idempotent B2C result: settle the liability to cash, reset the sim account, fund → active. */
  async handleRailResult(providerRef: string, success: boolean): Promise<{ result: string }> {
    const existing = await this.prisma.paymentEvent.findUnique({ where: { idempotencyKey: providerRef } });
    if (existing) return { result: 'duplicate' };
    const payout = await this.prisma.payout.findUnique({ where: { providerRef }, include: { evalAccount: { include: { program: true } } } });
    if (!payout) return { result: 'unknown' };
    if (payout.status === 'PAID') return { result: 'already_paid' };
    if (!success) {
      await this.prisma.payout.update({ where: { id: payout.id }, data: { status: 'REJECTED', rejectionNote: 'Rail failed.' } });
      return { result: 'failed' };
    }

    const usd = money(payout.payableMinor / 100, 10).toString();
    const size = payout.evalAccount.program.accountSize;
    try {
      await this.prisma.$transaction(async (tx) => {
        await tx.paymentEvent.create({ data: { provider: 'mpesa', kind: 'b2c_result', idempotencyKey: providerRef, payload: { providerRef, payoutId: payout.id } as Prisma.InputJsonValue, processedAt: new Date() } });
        await tx.payout.update({ where: { id: payout.id }, data: { status: 'PAID' } });
        // Settle: DR liability:trader_payout_payable / CR psp:mpesa:clearing (money out).
        await this.ledger.post({ description: `Payout ${payout.id} paid`, reference: `payout:${payout.id}:paid`, lines: [
          { code: 'liability:trader_payout_payable', debit: usd },
          { code: 'psp:mpesa:clearing', credit: usd },
        ] }, tx);
        // Reset the sim account to its starting balance (game state), close open positions.
        if (payout.evalAccount.simAccountId) {
          await tx.position.updateMany({ where: { accountId: payout.evalAccount.simAccountId, status: 'OPEN' }, data: { status: 'CLOSED', closedAt: new Date() } });
          await tx.tradingAccount.update({ where: { id: payout.evalAccount.simAccountId }, data: { balance: size, startingBalance: size } });
        }
        await tx.evalAccount.update({ where: { id: payout.evalAccountId }, data: { watermark: size, dayAnchorBalance: size, dayAnchorEquity: size } });
        await this.lifecycle.transition(payout.evalAccountId, 'FUNDED_ACTIVE', 'payout paid — account reset', undefined, tx);
        await tx.certificate.create({ data: { userId: payout.userId, evalAccountId: payout.evalAccountId, type: 'PAYOUT', detailsJson: { payableMinor: payout.payableMinor, currency: payout.currency } } });
        await tx.notification.create({ data: { userId: payout.userId, title: 'Payout paid', body: `Your payout of ${money(payout.payableMinor / 100).toString()} has been sent.` } });
      });
      this.logger.log(`Payout ${payout.id} PAID`);
      return { result: 'paid' };
    } catch (e) {
      if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2002') return { result: 'duplicate' };
      throw e;
    }
  }

  async reject(payoutId: string, staffId: string, note: string) {
    const p = await this.load(payoutId);
    if (p.status === 'PAID' || p.status === 'REJECTED') throw new BadRequestException({ code: 'bad_state', message: 'Payout already resolved.' });
    await this.prisma.$transaction(async (tx) => {
      if (p.status === 'APPROVED') {
        // Reverse the approval liability.
        const usd = money(p.payableMinor / 100, 10).toString();
        await this.ledger.post({ description: `Payout ${payoutId} rejected`, reference: `payout:${payoutId}:reject`, lines: [
          { code: 'liability:trader_payout_payable', debit: usd },
          { code: 'expense:trader_payouts', credit: usd },
        ] }, tx);
      }
      await tx.payout.update({ where: { id: payoutId }, data: { status: 'REJECTED', rejectionNote: note, approvedBy: staffId } });
      await this.lifecycle.transition(p.evalAccountId, 'FUNDED_ACTIVE', `payout rejected: ${note}`, staffId, tx);
    });
    await this.audit.write({ actorId: staffId, action: 'payout.reject', targetId: payoutId, metadata: { note } });
    return { ok: true };
  }

  listOwn(userId: string) {
    return this.prisma.payout.findMany({ where: { userId }, orderBy: { createdAt: 'desc' } });
  }

  private async load(payoutId: string) {
    const p = await this.prisma.payout.findUnique({ where: { id: payoutId } });
    if (!p) throw new NotFoundException({ code: 'payout_not_found', message: 'Payout not found.' });
    return p;
  }
}

/** Mask an MSISDN/address for storage/display (keep the tail). */
function maskDestination(dest: string): string {
  const s = dest.trim();
  if (s.length <= 4) return s;
  return `${'•'.repeat(Math.max(0, s.length - 4))}${s.slice(-4)}`;
}
