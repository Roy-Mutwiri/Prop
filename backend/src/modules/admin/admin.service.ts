import { BadRequestException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { CouponKind, EvalAccountStatus } from '@prisma/client';
import { PrismaService } from '../../common/prisma/prisma.service';
import { LedgerService } from '../ledger/ledger.service';
import { AuditService } from '../audit/audit.service';
import { money } from '../../common/money/decimal';
import { LifecycleService } from '../evaluations/lifecycle.service';

/** Backoffice queries + workflows that don't belong to a single domain service. */
@Injectable()
export class AdminService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly ledger: LedgerService,
    private readonly audit: AuditService,
    private readonly lifecycle: LifecycleService,
  ) {}

  // ── Payout queue (read; actions live on PayoutService via the controller) ──
  payoutQueue() {
    return this.prisma.payout.findMany({ include: { user: { select: { email: true } }, evalAccount: { select: { program: { select: { name: true } } } } }, orderBy: { createdAt: 'desc' }, take: 200 });
  }

  // ── Breaches + dual-approval override ──
  breaches() {
    return this.prisma.breachRecord.findMany({ include: { evalAccount: { select: { userId: true, program: { select: { name: true } }, simAccountId: true } } }, orderBy: { occurredAt: 'desc' }, take: 200 });
  }

  async requestOverride(breachRecordId: string, reason: string, approverId: string) {
    const breach = await this.prisma.breachRecord.findUnique({ where: { id: breachRecordId } });
    if (!breach) throw new NotFoundException({ code: 'breach_not_found', message: 'Breach not found.' });
    const override = await this.prisma.breachOverride.create({ data: { breachRecordId, evalAccountId: breach.evalAccountId, reason, firstApproverId: approverId, status: 'PENDING' } });
    await this.audit.write({ actorId: approverId, action: 'breach.override.request', targetType: 'breach', targetId: breachRecordId, metadata: { reason } });
    return { overrideId: override.id, status: 'PENDING' };
  }

  /** Second approver (must differ) → reinstate the account (BREACHED → ACTIVE, unlock sim). */
  async approveOverride(overrideId: string, approverId: string) {
    const o = await this.prisma.breachOverride.findUnique({ where: { id: overrideId } });
    if (!o) throw new NotFoundException({ code: 'override_not_found', message: 'Override not found.' });
    if (o.status !== 'PENDING') throw new BadRequestException({ code: 'bad_state', message: 'Override already resolved.' });
    if (o.firstApproverId === approverId) throw new ForbiddenException({ code: 'two_person', message: 'A second, different approver is required.' });

    const acc = await this.prisma.evalAccount.findUniqueOrThrow({ where: { id: o.evalAccountId } });
    await this.prisma.$transaction(async (tx) => {
      await tx.breachOverride.update({ where: { id: overrideId }, data: { status: 'APPROVED', secondApproverId: approverId, resolvedAt: new Date() } });
      if (acc.simAccountId) await tx.tradingAccount.update({ where: { id: acc.simAccountId }, data: { status: 'ACTIVE' } });
      // Give a clean slate so it doesn't immediately re-breach the same rule.
      const bal = acc.simAccountId ? (await tx.tradingAccount.findUniqueOrThrow({ where: { id: acc.simAccountId } })).balance : acc.watermark;
      await tx.evalAccount.update({ where: { id: o.evalAccountId }, data: { dayAnchorBalance: bal, dayAnchorEquity: bal } });
      await this.lifecycle.transition(o.evalAccountId, 'ACTIVE', `breach override approved (${o.reason})`, approverId, tx);
    });
    await this.audit.write({ actorId: approverId, action: 'breach.override.approve', targetType: 'eval_account', targetId: o.evalAccountId });
    return { status: 'APPROVED' };
  }

  overrides() {
    return this.prisma.breachOverride.findMany({ orderBy: { createdAt: 'desc' }, take: 100 });
  }

  // ── Finance ──
  async ledgerAccounts() {
    const accounts = await this.prisma.ledgerAccount.findMany({ orderBy: { code: 'asc' } });
    const out = [];
    for (const a of accounts) out.push({ code: a.code, kind: a.kind, balance: (await this.ledger.balance(a.code)).toDecimalPlaces(2).toNumber() });
    return out;
  }

  ledgerEntries(limit = 100) {
    return this.prisma.journalEntry.findMany({ include: { lines: { include: { account: { select: { code: true } } } } }, orderBy: { createdAt: 'desc' }, take: limit });
  }

  async revenueSummary() {
    const bal = async (code: string) => (await this.ledger.balance(code)).toDecimalPlaces(2).toNumber();
    const fees = await bal('revenue:challenge_fees');
    const payoutsPaid = -(await bal('expense:trader_payouts'));
    const commissions = -(await bal('expense:affiliate_commissions'));
    const refundsPending = await bal('liability:refunds_pending');
    const payoutPayable = await bal('liability:trader_payout_payable');
    const affiliatePayable = await bal('liability:affiliate_payable');
    const inv = await this.ledger.globalInvariant();
    return { fees, payoutsPaid, commissions, refundsPending, payoutPayable, affiliatePayable, net: money(fees - payoutsPaid - commissions).toNumber(), invariant: inv };
  }

  // ── Audit ──
  audit_(action?: string, limit = 200) {
    return this.prisma.auditLog.findMany({ where: action ? { action: { contains: action } } : {}, orderBy: { createdAt: 'desc' }, take: limit });
  }

  // ── Evaluations ──
  async searchEvalAccounts(q?: string) {
    return this.prisma.evalAccount.findMany({
      where: q ? { OR: [{ id: { contains: q } }, { user: { email: { contains: q } } }, { program: { slug: { contains: q } } }] } : {},
      include: { user: { select: { email: true } }, program: { select: { slug: true, name: true } } },
      orderBy: { createdAt: 'desc' },
      take: 100,
    });
  }

  evalTimeline(evalAccountId: string) {
    return this.prisma.evalAccountEvent.findMany({ where: { evalAccountId }, orderBy: { createdAt: 'asc' } });
  }

  async transitionEval(evalAccountId: string, to: EvalAccountStatus, reason: string, actorId: string) {
    await this.lifecycle.transition(evalAccountId, to, `manual: ${reason}`, actorId);
    return { ok: true };
  }

  // ── Affiliates / coupons ──
  affiliates() {
    return this.prisma.affiliate.findMany({ include: { user: { select: { email: true } }, _count: { select: { commissions: true } } }, orderBy: { createdAt: 'desc' } });
  }

  async approveAffiliate(id: string, actorId: string) {
    await this.prisma.affiliate.update({ where: { id }, data: { approved: true } });
    await this.audit.write({ actorId, action: 'affiliate.approve', targetId: id });
    return { ok: true };
  }

  /** Pay out an affiliate's accrued/payable commissions (settle the liability to cash). */
  async payAffiliate(affiliateId: string, actorId: string) {
    const commissions = await this.prisma.affiliateCommission.findMany({ where: { affiliateId, status: { in: ['ACCRUED', 'PAYABLE'] } } });
    const totalMinor = commissions.reduce((s, c) => s + c.amountMinor, 0);
    if (totalMinor <= 0) throw new BadRequestException({ code: 'nothing_due', message: 'No commissions due.' });
    const usd = money(totalMinor / 100, 10).toString();
    await this.prisma.$transaction(async (tx) => {
      await tx.affiliateCommission.updateMany({ where: { id: { in: commissions.map((c) => c.id) } }, data: { status: 'PAID' } });
      await this.ledger.post({ description: `Affiliate payout ${affiliateId}`, reference: `aff-payout:${affiliateId}:${Date.now()}`, lines: [
        { code: 'liability:affiliate_payable', debit: usd },
        { code: 'psp:mpesa:clearing', credit: usd },
      ] }, tx);
    });
    await this.audit.write({ actorId, action: 'affiliate.pay', targetId: affiliateId, metadata: { totalMinor } });
    return { paidMinor: totalMinor };
  }

  coupons() {
    return this.prisma.coupon.findMany({ orderBy: { createdAt: 'desc' } });
  }

  async createCoupon(code: string, kind: CouponKind, value: number, actorId: string) {
    const coupon = await this.prisma.coupon.create({ data: { code: code.trim().toUpperCase(), kind, value, active: true } });
    await this.audit.write({ actorId, action: 'coupon.create', targetId: coupon.id });
    return coupon;
  }

  async toggleCoupon(id: string, active: boolean, actorId: string) {
    await this.prisma.coupon.update({ where: { id }, data: { active } });
    await this.audit.write({ actorId, action: 'coupon.toggle', targetId: id, metadata: { active } });
    return { ok: true };
  }
}
