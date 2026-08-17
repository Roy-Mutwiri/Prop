import { BadRequestException, Injectable, Logger, NotFoundException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PaymentMethod, Prisma } from '@prisma/client';
import { randomBytes } from 'crypto';
import { PrismaService } from '../../common/prisma/prisma.service';
import { money } from '../../common/money/decimal';
import { LedgerService } from '../ledger/ledger.service';
import { AuditService } from '../audit/audit.service';
import { LifecycleService } from '../evaluations/lifecycle.service';
import { PaymentProvider, StkCallback } from './provider';
import { SimulatedMpesaProvider } from './simulated-mpesa.provider';
import { MpesaDarajaProvider } from './mpesa-daraja.provider';
import { CouponService } from './coupon.service';
import { AffiliateService } from './affiliate.service';

export interface QuoteResult {
  programSlug: string;
  name: string;
  baseMinor: number;
  discountMinor: number;
  totalMinor: number;
  currency: string;
  coupon: { valid: boolean; code?: string; reason?: string } | null;
  affiliate: { code: string } | null;
}

export interface PurchaseInput {
  programSlug: string;
  method: PaymentMethod;
  phone: string;
  couponCode?: string;
  affiliateRef?: string;
}

@Injectable()
export class PurchaseService {
  private readonly logger = new Logger('Purchase');
  private readonly provider: PaymentProvider;
  private readonly rate: number;

  constructor(
    private readonly prisma: PrismaService,
    private readonly config: ConfigService,
    private readonly ledger: LedgerService,
    private readonly audit: AuditService,
    private readonly lifecycle: LifecycleService,
    private readonly coupons: CouponService,
    private readonly affiliates: AffiliateService,
  ) {
    const live = config.get<boolean>('LIVE_PAYMENTS');
    const hasKeys = !!config.get<string>('MPESA_CONSUMER_KEY');
    this.provider = live && hasKeys ? new MpesaDarajaProvider(config) : new SimulatedMpesaProvider();
    this.rate = config.get<number>('USD_KES_RATE', 130);
    this.logger.log(`Payments provider: ${this.provider.name}`);
  }

  /** Price a checkout (validates the coupon, computes the discount). Pure read — no writes. */
  async quote(programSlug: string, couponCode?: string, affiliateRef?: string): Promise<QuoteResult> {
    const program = await this.prisma.program.findFirst({ where: { slug: programSlug, active: true } });
    if (!program) throw new NotFoundException({ code: 'program_not_found', message: 'Program not found.' });
    const baseMinor = program.priceMinor;
    const c = await this.coupons.validate(couponCode, baseMinor);
    const affiliate = await this.affiliates.resolve(affiliateRef);
    return {
      programSlug: program.slug,
      name: program.name,
      baseMinor,
      discountMinor: c.discountMinor,
      totalMinor: baseMinor - c.discountMinor,
      currency: program.priceCurrency,
      coupon: couponCode ? { valid: c.valid, code: c.code, reason: c.reason } : null,
      affiliate: affiliate ? { code: affiliate.code } : null,
    };
  }

  /** Start a purchase: create the Purchase, kick off the STK push, and (demo) schedule the callback. */
  async purchase(userId: string, dto: PurchaseInput): Promise<{ purchaseId: string; status: string; customerMessage: string }> {
    if (dto.method !== 'MPESA') throw new BadRequestException({ code: 'method_unavailable', message: 'Only M-Pesa is available right now.' });
    const program = await this.prisma.program.findFirst({ where: { slug: dto.programSlug, active: true } });
    if (!program) throw new NotFoundException({ code: 'program_not_found', message: 'Program not found.' });

    const c = await this.coupons.validate(dto.couponCode, program.priceMinor);
    if (dto.couponCode && !c.valid) throw new BadRequestException({ code: 'coupon_invalid', message: c.reason ?? 'Invalid coupon.' });
    const amountMinor = program.priceMinor - c.discountMinor;

    const purchase = await this.prisma.purchase.create({
      data: {
        userId,
        programId: program.id,
        method: 'MPESA',
        status: 'INITIATED',
        amountMinor,
        currency: program.priceCurrency,
        couponId: c.couponId ?? null,
        discountMinor: c.discountMinor,
        affiliateRef: dto.affiliateRef?.trim().toUpperCase() ?? null,
      },
    });

    const amountKes = Math.max(1, Math.round((amountMinor / 100) * this.rate));
    const init = await this.provider.initiatePurchase({ purchaseId: purchase.id, amountKes, phone: dto.phone, accountRef: purchase.id.slice(0, 12) });
    await this.prisma.purchase.update({ where: { id: purchase.id }, data: { providerRef: init.providerRef, status: 'PENDING' } });
    await this.audit.write({ actorId: userId, action: 'checkout.purchase.initiate', targetId: purchase.id, metadata: { program: program.slug, amountMinor } });

    // Demo: self-deliver a success callback shortly after (mirrors a real STK confirmation).
    if (this.provider.simulated) {
      setTimeout(() => {
        void this.handleStkCallback({
          checkoutRequestId: init.providerRef,
          resultCode: 0,
          resultDesc: 'The service request is processed successfully.',
          amount: amountKes,
          mpesaReceipt: 'SIM' + randomBytes(4).toString('hex').toUpperCase(),
          phone: dto.phone,
        }).catch((e) => this.logger.warn(`sim callback: ${(e as Error).message}`));
      }, 2000);
    }

    return { purchaseId: purchase.id, status: 'PENDING', customerMessage: init.customerMessage };
  }

  /**
   * Idempotent STK callback handler. The same callback ×N produces exactly one CONFIRMED purchase, one
   * revenue entry, and one provisioned account: guarded by a pre-check + the payment_events unique key
   * (a concurrent duplicate fails the tx with P2002, rolled back). Provisioning is inside the same tx.
   */
  async handleStkCallback(cb: StkCallback): Promise<{ result: string; evalAccountId?: string }> {
    const existing = await this.prisma.paymentEvent.findUnique({ where: { idempotencyKey: cb.checkoutRequestId } });
    if (existing) return { result: 'duplicate' };

    const purchase = await this.prisma.purchase.findUnique({ where: { providerRef: cb.checkoutRequestId } });
    if (!purchase) {
      await this.recordEvent(cb, null);
      return { result: 'unknown_purchase' };
    }
    if (purchase.status === 'CONFIRMED') return { result: 'already_confirmed' };

    if (cb.resultCode !== 0) {
      await this.prisma.$transaction(async (tx) => {
        await tx.paymentEvent.create({ data: this.eventData(cb) });
        await tx.purchase.update({ where: { id: purchase.id }, data: { status: 'FAILED' } });
      });
      return { result: 'failed' };
    }

    const affiliate = await this.affiliates.resolve(purchase.affiliateRef);
    const receipt = cb.mpesaReceipt ?? cb.checkoutRequestId;
    const feeUsd = money(purchase.amountMinor / 100, 10).toString();

    try {
      const evalAccountId = await this.prisma.$transaction(async (tx) => {
        await tx.paymentEvent.create({ data: this.eventData(cb) }); // UNIQUE idempotencyKey
        await tx.purchase.update({ where: { id: purchase.id }, data: { status: 'CONFIRMED', receipt } });
        // Fee revenue (real money): DR psp clearing (ASSET) / CR revenue:challenge_fees (REVENUE).
        await this.ledger.post(
          { description: `Challenge fee ${purchase.id}`, reference: receipt, lines: [
            { code: 'psp:mpesa:clearing', debit: feeUsd },
            { code: 'revenue:challenge_fees', credit: feeUsd },
          ] },
          tx,
        );
        if (purchase.couponId) await this.coupons.redeem(purchase.couponId, tx);
        if (affiliate) await this.affiliates.accrue(tx, affiliate, purchase.id, purchase.amountMinor, receipt);
        const id = await this.lifecycle.provision(purchase.userId, purchase.programId, { tx, purchaseId: purchase.id });
        await tx.notification.create({ data: { userId: purchase.userId, title: 'Challenge account ready', body: `Payment received (${receipt}). Your simulated account is provisioned — start trading.` } });
        return id;
      });
      await this.audit.write({ action: 'checkout.purchase.confirm', targetId: purchase.id, metadata: { receipt } });
      this.logger.log(`Purchase ${purchase.id} CONFIRMED → account ${evalAccountId}`);
      return { result: 'confirmed', evalAccountId };
    } catch (e) {
      if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2002') return { result: 'duplicate' };
      throw e;
    }
  }

  /** Purchase status for the checkout success screen (+ provisioned account credentials once confirmed). */
  async status(userId: string, purchaseId: string) {
    const purchase = await this.prisma.purchase.findFirst({ where: { id: purchaseId, userId }, include: { program: true } });
    if (!purchase) throw new NotFoundException({ code: 'purchase_not_found', message: 'Purchase not found.' });
    const evalAccount = purchase.status === 'CONFIRMED' ? await this.prisma.evalAccount.findFirst({ where: { purchaseId: purchase.id } }) : null;
    return {
      purchaseId: purchase.id,
      status: purchase.status,
      program: { slug: purchase.program.slug, name: purchase.program.name, accountSize: Number(purchase.program.accountSize), currency: purchase.program.currency },
      amountMinor: purchase.amountMinor,
      account: evalAccount ? { id: evalAccount.id, login: evalAccount.platformLogin, server: evalAccount.platformServer } : null,
    };
  }

  /** Refund a confirmed purchase (RISK/ADMIN): reversing ledger entries + REFUNDED states. */
  async refund(purchaseId: string, actorId: string) {
    const purchase = await this.prisma.purchase.findUnique({ where: { id: purchaseId } });
    if (!purchase) throw new NotFoundException({ code: 'purchase_not_found', message: 'Purchase not found.' });
    if (purchase.status !== 'CONFIRMED') throw new BadRequestException({ code: 'not_refundable', message: 'Only confirmed purchases can be refunded.' });
    const receipt = purchase.receipt ?? purchase.id;
    const feeUsd = money(purchase.amountMinor / 100, 10).toString();

    await this.prisma.$transaction(async (tx) => {
      // Reverse the fee: DR revenue:challenge_fees / CR liability:refunds_pending.
      await this.ledger.post(
        { description: `Refund ${purchase.id}`, reference: `${receipt}:refund`, lines: [
          { code: 'revenue:challenge_fees', debit: feeUsd },
          { code: 'liability:refunds_pending', credit: feeUsd },
        ] },
        tx,
      );
      await this.affiliates.reverse(tx, purchase.id, receipt);
      await tx.purchase.update({ where: { id: purchase.id }, data: { status: 'REFUNDED' } });
      const evalAccount = await tx.evalAccount.findFirst({ where: { purchaseId: purchase.id } });
      if (evalAccount) await this.lifecycle.transition(evalAccount.id, 'REFUNDED', 'purchase refunded', actorId, tx);
    });
    await this.audit.write({ actorId, action: 'checkout.purchase.refund', targetId: purchase.id });
    return { refunded: true };
  }

  private eventData(cb: StkCallback): Prisma.PaymentEventCreateInput {
    return { provider: 'mpesa', kind: 'stk_callback', idempotencyKey: cb.checkoutRequestId, payload: cb as unknown as Prisma.InputJsonValue, processedAt: new Date() };
  }

  private async recordEvent(cb: StkCallback, _purchaseId: string | null): Promise<void> {
    try {
      await this.prisma.paymentEvent.create({ data: this.eventData(cb) });
    } catch {
      /* unique race — already recorded */
    }
  }
}
