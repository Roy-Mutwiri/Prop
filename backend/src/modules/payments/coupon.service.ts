import { Injectable } from '@nestjs/common';
import { CouponKind, Prisma } from '@prisma/client';
import { PrismaService } from '../../common/prisma/prisma.service';

export interface CouponValidation {
  valid: boolean;
  reason?: string;
  couponId?: string;
  code?: string;
  discountMinor: number;
}

/** Compute a coupon discount in minor units (pure — property-tested). */
export function computeDiscount(kind: CouponKind, value: number, baseMinor: number): number {
  if (kind === 'PERCENT') return Math.min(baseMinor, Math.round((baseMinor * value) / 100));
  return Math.min(baseMinor, Math.max(0, Math.round(value))); // FIXED (value already in minor units)
}

@Injectable()
export class CouponService {
  constructor(private readonly prisma: PrismaService) {}

  /** Validate a coupon against a base fee (minor units) and return the discount, or a reason it's invalid. */
  async validate(code: string | undefined, baseMinor: number, now = new Date()): Promise<CouponValidation> {
    if (!code) return { valid: false, discountMinor: 0 };
    const coupon = await this.prisma.coupon.findUnique({ where: { code: code.trim().toUpperCase() } });
    if (!coupon) return { valid: false, reason: 'Unknown code.', discountMinor: 0 };
    if (!coupon.active) return { valid: false, reason: 'This code is no longer active.', discountMinor: 0 };
    if (coupon.startsAt && now < coupon.startsAt) return { valid: false, reason: 'This code is not active yet.', discountMinor: 0 };
    if (coupon.endsAt && now > coupon.endsAt) return { valid: false, reason: 'This code has expired.', discountMinor: 0 };
    if (coupon.maxRedemptions !== null && coupon.redeemed >= coupon.maxRedemptions) {
      return { valid: false, reason: 'This code has reached its redemption limit.', discountMinor: 0 };
    }
    return { valid: true, couponId: coupon.id, code: coupon.code, discountMinor: computeDiscount(coupon.kind, coupon.value, baseMinor) };
  }

  /** Increment a coupon's redemption count (call inside the confirm transaction). */
  async redeem(couponId: string, tx: Prisma.TransactionClient): Promise<void> {
    await tx.coupon.update({ where: { id: couponId }, data: { redeemed: { increment: 1 } } });
  }
}
