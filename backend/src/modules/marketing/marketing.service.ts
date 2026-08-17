import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PrismaService } from '../../common/prisma/prisma.service';

/** Public marketing data — every number computed from the real DB (never fabricated). */
@Injectable()
export class MarketingService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly config: ConfigService,
  ) {}

  async stats() {
    const [fundedTraders, paid, programs, countries] = await Promise.all([
      this.prisma.evalAccount.count({ where: { status: 'FUNDED_ACTIVE' } }),
      this.prisma.payout.aggregate({ where: { status: 'PAID' }, _sum: { payableMinor: true } }),
      this.prisma.program.count({ where: { active: true } }),
      this.prisma.user.findMany({ where: { role: 'CLIENT' }, select: { country: true }, distinct: ['country'] }),
    ]);
    return {
      fundedTraders,
      totalPaidOutMinor: paid._sum.payableMinor ?? 0,
      countries: countries.filter((c) => c.country).length,
      programs,
      // Demo while payments aren't live — the UI labels these "demo data" (never fabricated).
      demo: !(this.config.get<boolean>('LIVE_PAYMENTS') ?? false),
    };
  }

  async leaderboard(period = 'all-time') {
    const rows = await this.prisma.leaderboardEntry.findMany({ where: { period }, orderBy: [{ rank: 'asc' }, { createdAt: 'asc' }], take: 100 });
    return rows.map((r) => ({ rank: r.rank, displayName: r.displayName, country: r.country, metric: r.metricJson, isDemo: r.isDemo }));
  }
}
