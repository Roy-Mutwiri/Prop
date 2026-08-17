import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { EvaluationsModule } from '../evaluations/evaluations.module';
import { PayoutsModule } from '../payouts/payouts.module';
import { KycModule } from '../kyc/kyc.module';
import { FraudModule } from '../fraud/fraud.module';
import { AdminService } from './admin.service';
import { AdminController } from './admin.controller';

/** Admin/risk backoffice: payout queue (maker-checker), KYC, breach review + override, fraud desk,
 *  finance, audit, evaluations, affiliates/coupons. RBAC enforced per route. */
@Module({
  imports: [AuthModule, EvaluationsModule, PayoutsModule, KycModule, FraudModule],
  controllers: [AdminController],
  providers: [AdminService],
})
export class AdminModule {}
