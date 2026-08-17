import { Injectable, Logger, OnModuleInit } from '@nestjs/common';
import { PrismaService } from '../../common/prisma/prisma.service';
import { LedgerService } from '../ledger/ledger.service';
import { AuditService } from '../audit/audit.service';

const INTERVAL_MS = 3_600_000; // hourly

/** Periodic finance check: the global ledger invariant + every confirmed purchase matched to its entry. */
@Injectable()
export class ReconciliationService implements OnModuleInit {
  private readonly logger = new Logger('Reconciliation');

  constructor(
    private readonly prisma: PrismaService,
    private readonly ledger: LedgerService,
    private readonly audit: AuditService,
  ) {}

  onModuleInit(): void {
    setTimeout(() => void this.run(), 15_000);
    setInterval(() => void this.run(), INTERVAL_MS);
  }

  async run(): Promise<{ balanced: boolean; unmatched: number }> {
    const inv = await this.ledger.globalInvariant();
    const confirmed = await this.prisma.purchase.findMany({ where: { status: 'CONFIRMED' } });
    let unmatched = 0;
    for (const p of confirmed) {
      if (!p.receipt) {
        unmatched++;
        continue;
      }
      const entry = await this.prisma.journalEntry.findFirst({ where: { reference: p.receipt } });
      if (!entry) unmatched++;
    }
    if (!inv.balanced || unmatched > 0) {
      this.logger.error(`Reconciliation mismatch: balanced=${inv.balanced} unmatched=${unmatched}`);
      await this.audit.write({ action: 'reconciliation.mismatch', metadata: { ...inv, unmatched } });
    } else {
      this.logger.log(`Reconciliation ok (${confirmed.length} purchases, ledger balanced)`);
    }
    return { balanced: inv.balanced, unmatched };
  }
}
