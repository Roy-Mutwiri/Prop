import { Injectable, Logger, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { PrismaService } from '../../common/prisma/prisma.service';
import { D, Decimal } from '../../common/money/decimal';
import { TradingService } from '../trading/trading.service';
import { dayKey, isBoundaryMinute } from '../rules-engine/day-boundary';

const TICK_MS = 60_000; // check boundaries every minute

/**
 * Daily-snapshot job (brief §6.3). At each program's day boundary (dayBoundaryTz + dayBoundaryTime) it
 * writes a DailySnapshot per active eval account (the anchor for the next day's daily-loss rule), sets
 * the day-anchor balance/equity, and bumps the EOD trailing watermark from the closing balance
 * (max(watermark, balance) — a no-op for intraday accounts whose watermark already tracks equity peaks).
 */
@Injectable()
export class SnapshotJob implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger('SnapshotJob');
  private timer: NodeJS.Timeout | null = null;
  private running = false;
  private lastFired = new Map<string, string>(); // programId → last day boundary handled

  constructor(
    private readonly prisma: PrismaService,
    private readonly trading: TradingService,
  ) {}

  onModuleInit(): void {
    this.timer = setInterval(() => void this.tick(), TICK_MS);
    this.logger.log('Daily-snapshot job started (60s)');
  }
  onModuleDestroy(): void {
    if (this.timer) clearInterval(this.timer);
  }

  /** Run the boundary check now (used by tests/scenarios to force a snapshot). */
  async runBoundary(programId: string, now = Date.now()): Promise<number> {
    const program = await this.prisma.program.findUnique({ where: { id: programId } });
    if (!program) return 0;
    const accounts = await this.prisma.evalAccount.findMany({ where: { programId, status: { in: ['ACTIVE', 'FUNDED_ACTIVE'] }, simAccountId: { not: null } } });
    const key = dayKey(now, program.dayBoundaryTz, program.dayBoundaryTime);
    let count = 0;
    for (const acc of accounts) {
      const snap = await this.trading.snapshot(acc.userId, acc.simAccountId!);
      const balance = D(snap.balance);
      const equity = D(snap.equity);
      const traded = (await this.prisma.trade.count({ where: { accountId: acc.simAccountId!, executedAt: { gte: new Date(now - 86_400_000) } } })) > 0;
      const newWatermark = Decimal.max(D(acc.watermark.toString()), balance);
      await this.prisma.dailySnapshot.upsert({
        where: { evalAccountId_boundaryDate: { evalAccountId: acc.id, boundaryDate: new Date(`${key}T00:00:00.000Z`) } },
        update: { balance: balance.toString(), equity: equity.toString(), watermark: newWatermark.toString(), tradedToday: traded },
        create: { evalAccountId: acc.id, simAccountId: acc.simAccountId!, boundaryDate: new Date(`${key}T00:00:00.000Z`), balance: balance.toString(), equity: equity.toString(), watermark: newWatermark.toString(), tradedToday: traded },
      });
      await this.prisma.evalAccount.update({
        where: { id: acc.id },
        data: { dayAnchorBalance: balance.toString(), dayAnchorEquity: equity.toString(), watermark: newWatermark.toString() },
      });
      count++;
    }
    if (count) this.logger.log(`Boundary ${program.slug} ${key}: ${count} snapshot(s)`);
    return count;
  }

  private async tick(): Promise<void> {
    if (this.running) return;
    this.running = true;
    try {
      const now = Date.now();
      const programs = await this.prisma.program.findMany({ where: { active: true } });
      for (const p of programs) {
        if (!isBoundaryMinute(now, p.dayBoundaryTz, p.dayBoundaryTime)) continue;
        const key = dayKey(now, p.dayBoundaryTz, p.dayBoundaryTime);
        if (this.lastFired.get(p.id) === key) continue; // once per boundary
        this.lastFired.set(p.id, key);
        await this.runBoundary(p.id, now);
      }
    } catch (e) {
      this.logger.warn(`tick: ${(e as Error).message}`);
    } finally {
      this.running = false;
    }
  }
}
