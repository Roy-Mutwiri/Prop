import { Injectable } from '@nestjs/common';
import { Affiliate, Prisma } from '@prisma/client';
import { PrismaService } from '../../common/prisma/prisma.service';
import { money } from '../../common/money/decimal';
import { LedgerService } from '../ledger/ledger.service';

/**
 * Affiliate attribution + commission accrual. Commissions accrue on CONFIRMED purchases into
 * `liability:affiliate_payable` (their own payout queue lands with payouts). Real money → the ledger.
 */
@Injectable()
export class AffiliateService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly ledger: LedgerService,
  ) {}

  /** Resolve an approved affiliate by referral code (case-insensitive). */
  async resolve(code: string | undefined | null): Promise<Affiliate | null> {
    if (!code) return null;
    return this.prisma.affiliate.findFirst({ where: { code: code.trim().toUpperCase(), approved: true } });
  }

  async recordEvent(affiliateId: string, kind: string, ip?: string): Promise<void> {
    await this.prisma.affiliateEvent.create({ data: { affiliateId, kind, ip: ip ?? null } });
  }

  /**
   * Accrue a commission for a confirmed purchase (call inside the confirm transaction). Posts a balanced
   * entry DR expense:affiliate_commissions / CR liability:affiliate_payable, in USD.
   */
  async accrue(
    tx: Prisma.TransactionClient,
    affiliate: Affiliate,
    purchaseId: string,
    feeMinor: number,
    receipt: string,
  ): Promise<void> {
    const commissionMinor = Math.round((feeMinor * affiliate.commissionPct) / 100);
    if (commissionMinor <= 0) return;
    const usd = money(commissionMinor / 100, 10).toString();
    await tx.affiliateCommission.create({ data: { affiliateId: affiliate.id, purchaseId, amountMinor: commissionMinor, status: 'ACCRUED' } });
    await this.ledger.post(
      {
        description: 'Affiliate commission accrual',
        reference: `${receipt}:aff`,
        lines: [
          { code: 'expense:affiliate_commissions', debit: usd },
          { code: 'liability:affiliate_payable', credit: usd },
        ],
      },
      tx,
    );
  }

  /** Reverse a purchase's commission on refund. */
  async reverse(tx: Prisma.TransactionClient, purchaseId: string, receipt: string): Promise<void> {
    const commissions = await tx.affiliateCommission.findMany({ where: { purchaseId, status: { in: ['ACCRUED', 'PAYABLE'] } } });
    for (const c of commissions) {
      const usd = money(c.amountMinor / 100, 10).toString();
      await tx.affiliateCommission.update({ where: { id: c.id }, data: { status: 'REVERSED' } });
      await this.ledger.post(
        {
          description: 'Affiliate commission reversal',
          reference: `${receipt}:aff:rev`,
          lines: [
            { code: 'liability:affiliate_payable', debit: usd },
            { code: 'expense:affiliate_commissions', credit: usd },
          ],
        },
        tx,
      );
    }
  }
}
