import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { EvaluationsModule } from '../evaluations/evaluations.module';
import { PayoutService } from './payout.service';
import { PayoutsController } from './payouts.controller';

/** Money OUT: payout eligibility, request→KYC gate→maker-checker→B2C rail→PAID→sim reset. */
@Module({
  imports: [AuthModule, EvaluationsModule],
  controllers: [PayoutsController],
  providers: [PayoutService],
  exports: [PayoutService],
})
export class PayoutsModule {}
