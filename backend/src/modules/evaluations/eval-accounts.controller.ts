import { Controller, Get, Param, UseGuards } from '@nestjs/common';
import { PrismaService } from '../../common/prisma/prisma.service';
import { SessionGuard } from '../auth/session.guard';
import { CurrentUser } from '../auth/decorators';
import { AuthedUser } from '../auth/auth.types';
import { EvaluationService } from './evaluation.service';

/** Trader dashboard API: the user's eval accounts + full live objectives, breach evidence, timeline. */
@Controller('accounts')
@UseGuards(SessionGuard)
export class EvalAccountsController {
  constructor(
    private readonly evaluation: EvaluationService,
    private readonly prisma: PrismaService,
  ) {}

  @Get()
  async list(@CurrentUser() user: AuthedUser) {
    const accounts = await this.prisma.evalAccount.findMany({
      where: { userId: user.id },
      include: { program: true },
      orderBy: { createdAt: 'desc' },
    });
    const out = [];
    for (const acc of accounts) {
      // Terminal/awaiting accounts get a cheap summary; live ones get computed objectives at-a-glance.
      let equity = Number(acc.program.accountSize);
      let objectives = null;
      try {
        const o = await this.evaluation.computeObjectives(user.id, acc.id);
        equity = o.equity;
        objectives = {
          target: o.results.find((r) => r.kind === 'target') ?? null,
          dailyLoss: o.results.find((r) => r.kind === 'daily_loss') ?? null,
          drawdown: o.results.find((r) => r.kind === 'max_drawdown') ?? null,
          canPass: o.canPass,
          payout: o.payout,
        };
      } catch {
        /* not evaluable (e.g. no sim account) — cheap summary only */
      }
      out.push({
        id: acc.id,
        status: acc.status,
        phaseIndex: acc.phaseIndex,
        program: { slug: acc.program.slug, name: acc.program.name, assetClass: acc.program.assetClass, accountSize: Number(acc.program.accountSize), currency: acc.program.currency },
        equity,
        objectives,
      });
    }
    return { accounts: out };
  }

  @Get(':id')
  async detail(@CurrentUser() user: AuthedUser, @Param('id') id: string) {
    const objectives = await this.evaluation.computeObjectives(user.id, id);
    const [breach, timeline] = await Promise.all([
      this.prisma.breachRecord.findFirst({ where: { evalAccountId: id }, orderBy: { occurredAt: 'desc' } }),
      this.prisma.evalAccountEvent.findMany({ where: { evalAccountId: id }, orderBy: { createdAt: 'asc' } }),
    ]);
    return {
      objectives,
      breach: breach
        ? {
            ruleType: breach.ruleType,
            threshold: Number(breach.threshold),
            observedValue: Number(breach.observedValue),
            equitySnapshot: Number(breach.equitySnapshot),
            openPositions: breach.openPositions,
            evidence: breach.evidence,
            occurredAt: breach.occurredAt,
          }
        : null,
      timeline: timeline.map((e) => ({ from: e.fromStatus, to: e.toStatus, reason: e.reason, at: e.createdAt })),
    };
  }
}
