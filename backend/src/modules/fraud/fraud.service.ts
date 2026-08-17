import { Injectable, Logger } from '@nestjs/common';
import { FraudSignalStatus, Prisma } from '@prisma/client';
import { PrismaService } from '../../common/prisma/prisma.service';
import { AuditService } from '../audit/audit.service';

/**
 * Fraud & abuse SIGNALS → a human review queue (brief §6.7). Enforcement is always a human decision,
 * audited — never an auto-ban. Signal generation is deliberately conservative; the review is the point.
 */
@Injectable()
export class FraudService {
  private readonly logger = new Logger('Fraud');

  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  /** Run the detection passes and enqueue any new signals. Returns how many were created. */
  async runScan(actorId?: string): Promise<{ created: number }> {
    let created = 0;
    created += await this.multiAccountIp();
    created += await this.purchaseVelocity();
    created += await this.inverseTradeCorrelation();
    await this.audit.write({ actorId, action: 'fraud.scan', metadata: { created } });
    this.logger.log(`Fraud scan: ${created} new signal(s)`);
    return { created };
  }

  /** ≥2 distinct account-holders sharing a session IP. */
  private async multiAccountIp(): Promise<number> {
    const sessions = await this.prisma.session.findMany({ where: { ip: { not: null } }, select: { ip: true, userId: true } });
    const byIp = new Map<string, Set<string>>();
    for (const s of sessions) {
      if (!s.ip) continue;
      (byIp.get(s.ip) ?? byIp.set(s.ip, new Set()).get(s.ip)!).add(s.userId);
    }
    let n = 0;
    for (const [ip, users] of byIp) {
      if (users.size < 2) continue;
      const withAccounts = await this.prisma.evalAccount.findMany({ where: { userId: { in: [...users] } }, select: { userId: true, id: true } });
      const distinct = new Set(withAccounts.map((a) => a.userId));
      if (distinct.size >= 2) n += await this.enqueue('multi_account_ip', `ip:${ip}`, 60, { ip, users: [...distinct] });
    }
    return n;
  }

  /** ≥3 purchases from one user within an hour. */
  private async purchaseVelocity(): Promise<number> {
    const since = new Date(Date.now() - 3_600_000);
    const rows = await this.prisma.purchase.groupBy({ by: ['userId'], where: { createdAt: { gte: since } }, _count: { _all: true } });
    let n = 0;
    for (const r of rows) if (r._count._all >= 3) n += await this.enqueue('purchase_velocity', `pv:${r.userId}`, 40, { userId: r.userId, count: r._count._all });
    return n;
  }

  /** Opposite-side positions on the same symbol across different accounts (group-hedging signal). */
  private async inverseTradeCorrelation(): Promise<number> {
    const since = new Date(Date.now() - 86_400_000);
    const trades = await this.prisma.trade.findMany({ where: { kind: 'OPEN', executedAt: { gte: since } }, select: { instrumentId: true, side: true, accountId: true } });
    const byInstr = new Map<string, { buys: Set<string>; sells: Set<string> }>();
    for (const t of trades) {
      const e = byInstr.get(t.instrumentId) ?? byInstr.set(t.instrumentId, { buys: new Set(), sells: new Set() }).get(t.instrumentId)!;
      (t.side === 'BUY' ? e.buys : e.sells).add(t.accountId);
    }
    let n = 0;
    for (const [instrumentId, e] of byInstr) {
      const opposed = [...e.buys].filter((a) => !e.sells.has(a)).length > 0 && [...e.sells].filter((a) => !e.buys.has(a)).length > 0;
      if (opposed && e.buys.size + e.sells.size >= 2) n += await this.enqueue('inverse_trade_correlation', `inv:${instrumentId}`, 50, { instrumentId, buyAccounts: [...e.buys], sellAccounts: [...e.sells] });
    }
    return n;
  }

  /** Create a signal unless an OPEN one with the same key already exists (idempotent per key). */
  private async enqueue(kind: string, key: string, score: number, evidence: Record<string, unknown>): Promise<number> {
    const existing = await this.prisma.fraudSignal.findFirst({ where: { kind, status: 'OPEN', evidence: { path: ['key'], equals: key } } });
    if (existing) return 0;
    await this.prisma.fraudSignal.create({ data: { kind, score, status: 'OPEN', evidence: { key, ...evidence } as Prisma.InputJsonValue } });
    return 1;
  }

  list(status?: FraudSignalStatus) {
    return this.prisma.fraudSignal.findMany({ where: status ? { status } : {}, orderBy: [{ score: 'desc' }, { createdAt: 'desc' }], take: 200 });
  }

  async review(signalId: string, decision: 'DISMISSED' | 'ACTIONED', reviewerId: string) {
    await this.prisma.fraudSignal.update({ where: { id: signalId }, data: { status: decision, reviewedBy: reviewerId, reviewedAt: new Date() } });
    await this.audit.write({ actorId: reviewerId, action: `fraud.${decision.toLowerCase()}`, targetType: 'fraud_signal', targetId: signalId });
    return { status: decision };
  }
}
