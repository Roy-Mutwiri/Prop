import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { MarketDataModule } from '../market-data/market-data.module';
import { TradingModule } from '../trading/trading.module';
import { LifecycleService } from './lifecycle.service';
import { BreachService } from './breach.service';
import { EvaluationService } from './evaluation.service';
import { SnapshotJob } from './snapshot-job.service';
import { EvalAccountsController } from './eval-accounts.controller';

/**
 * The enforcement heart: lifecycle state machine, breach service (immutable evidence), the ~1 Hz rules
 * evaluation loop, the daily-snapshot job, and the trader-dashboard API. Depends on the sim venue
 * (TradingModule / MarketDataModule) and consumes the pure evaluators in `../rules-engine`.
 */
@Module({
  imports: [AuthModule, TradingModule, MarketDataModule],
  controllers: [EvalAccountsController],
  providers: [LifecycleService, BreachService, EvaluationService, SnapshotJob],
  exports: [LifecycleService, EvaluationService, SnapshotJob],
})
export class EvaluationsModule {}
