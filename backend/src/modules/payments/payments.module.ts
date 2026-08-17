import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { LedgerModule } from '../ledger/ledger.module';
import { EvaluationsModule } from '../evaluations/evaluations.module';
import { PurchaseService } from './purchase.service';
import { CouponService } from './coupon.service';
import { AffiliateService } from './affiliate.service';
import { ReconciliationService } from './reconciliation.service';
import { CheckoutController } from './checkout.controller';
import { PaymentsController } from './payments.controller';
import { RateLimitGuard } from '../../common/rate-limit/rate-limit.guard';

/**
 * Checkout & real-money intake: challenge-fee purchases via M-Pesa (Daraja live behind LIVE_PAYMENTS,
 * simulated otherwise), coupons, affiliate accrual, the idempotent confirm→revenue→auto-provision flow,
 * refunds, and reconciliation. Depends on the ledger (real money) and the lifecycle (provisioning).
 */
@Module({
  imports: [AuthModule, LedgerModule, EvaluationsModule],
  controllers: [CheckoutController, PaymentsController],
  providers: [PurchaseService, CouponService, AffiliateService, ReconciliationService, RateLimitGuard],
  exports: [PurchaseService],
})
export class PaymentsModule {}
