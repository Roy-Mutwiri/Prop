import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { validateEnv } from './common/config/env';
import { PrismaModule } from './common/prisma/prisma.module';
import { RedisModule } from './common/redis/redis.module';
import { AuditModule } from './modules/audit/audit.module';
import { AuthModule } from './modules/auth/auth.module';
import { UsersModule } from './modules/users/users.module';
import { MetaModule } from './modules/meta/meta.module';
import { LedgerModule } from './modules/ledger/ledger.module';
import { ProgramsModule } from './modules/programs/programs.module';
import { MarketDataModule } from './modules/market-data/market-data.module';
import { TradingModule } from './modules/trading/trading.module';
import { EvaluationsModule } from './modules/evaluations/evaluations.module';
import { PaymentsModule } from './modules/payments/payments.module';
import { PayoutsModule } from './modules/payouts/payouts.module';
import { KycModule } from './modules/kyc/kyc.module';
import { FraudModule } from './modules/fraud/fraud.module';
import { AdminModule } from './modules/admin/admin.module';
import { MarketingModule } from './modules/marketing/marketing.module';
import { CertificatesModule } from './modules/certificates/certificates.module';
import { NotificationsModule } from './modules/notifications/notifications.module';
import { GatewayModule } from './gateway/gateway.module';

/**
 * Phase 1–2 wiring: foundation (config/prisma/redis/audit/auth/users/meta), the ledger core, the
 * programs / versioned-rulesets vertical, and the SIMULATED VENUE (market-data + trading engine +
 * WS gateway). Later phases add rules-engine evaluators, payments, payouts, admin, fraud.
 */
@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true, validate: validateEnv }),
    PrismaModule,
    RedisModule,
    AuditModule,
    AuthModule,
    UsersModule,
    MetaModule,
    LedgerModule,
    ProgramsModule,
    MarketDataModule,
    TradingModule,
    EvaluationsModule,
    PaymentsModule,
    PayoutsModule,
    KycModule,
    FraudModule,
    AdminModule,
    GatewayModule,
  ],
})
export class AppModule {}
