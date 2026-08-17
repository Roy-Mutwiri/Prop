/**
 * End-to-end lifecycle + breach scenarios against a throwaway embedded Postgres. Drives the real
 * services (no live feed needed — equity == sim balance with no open positions) to prove:
 *   1. a daily-loss breach → BREACHED + an IMMUTABLE evidence record (raw UPDATE throws),
 *   2. a trailing-DD breach (intraday, lock+buffer),
 *   3. profit-target + min-days → phase pass → FUNDED (sim reset, PhaseResult, Certificate),
 * and that the double-entry ledger stays at 0 lines throughout (sim P&L is game state).
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import EmbeddedPostgres from 'embedded-postgres';
import { Client } from 'pg';
import { PrismaClient } from '@prisma/client';
import { execSync } from 'child_process';
import { readdirSync, readFileSync, rmSync } from 'fs';
import * as path from 'path';
import { AuditService } from '../src/modules/audit/audit.service';
import { LifecycleService } from '../src/modules/evaluations/lifecycle.service';
import { BreachService } from '../src/modules/evaluations/breach.service';
import { EvaluationService } from '../src/modules/evaluations/evaluation.service';
import { TradingService } from '../src/modules/trading/trading.service';

const PORT = 5547;
const DB = 'aurumfunded_p3';
const DATA_DIR = path.resolve(__dirname, '../.devdata/p3-pg');
const URL = `postgresql://postgres:postgres@localhost:${PORT}/${DB}?schema=public`;
const SQL_DIR = path.resolve(__dirname, '../prisma/sql');

let pg: EmbeddedPostgres;
let prisma: PrismaClient;
let evaluation: EvaluationService;
let userId: string;

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const marketStub: any = { getInstrument: () => undefined, getQuote: async () => null, getConvRate: async () => 1, listInstruments: () => [] };

async function programId(slug: string): Promise<string> {
  return (await prisma.program.findUniqueOrThrow({ where: { slug } })).id;
}

beforeAll(async () => {
  rmSync(DATA_DIR, { recursive: true, force: true });
  pg = new EmbeddedPostgres({ databaseDir: DATA_DIR, user: 'postgres', password: 'postgres', port: PORT, persistent: false });
  await pg.initialise();
  await pg.start();
  const admin = pg.getPgClient();
  await admin.connect();
  await admin.query(`CREATE DATABASE ${DB} WITH ENCODING 'UTF8' LC_COLLATE 'C' LC_CTYPE 'C' TEMPLATE template0`);
  await admin.end();

  execSync('npx prisma db push --skip-generate --accept-data-loss', { stdio: 'inherit', env: { ...process.env, DATABASE_URL: URL } });
  const trig = new Client({ connectionString: URL });
  await trig.connect();
  for (const f of readdirSync(SQL_DIR).filter((x) => x.endsWith('.sql')).sort()) await trig.query(readFileSync(path.join(SQL_DIR, f), 'utf8'));
  await trig.end();
  execSync('npx ts-node --transpile-only prisma/seed.ts', { stdio: 'inherit', env: { ...process.env, DATABASE_URL: URL } });

  prisma = new PrismaClient({ datasources: { db: { url: URL } } });
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const audit = new AuditService(prisma as any);
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const lifecycle = new LifecycleService(prisma as any, audit);
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const trading = new TradingService(prisma as any, marketStub, audit);
  const breach = new BreachService(prisma as never, trading, lifecycle, audit);
  evaluation = new EvaluationService(prisma as never, trading, marketStub, breach, lifecycle);

  const u = await prisma.user.create({ data: { email: 'scenario@aurumfunded.com', passwordHash: 'x' } });
  userId = u.id;
}, 180_000);

afterAll(async () => {
  await prisma?.$disconnect();
  await pg?.stop();
  rmSync(DATA_DIR, { recursive: true, force: true });
});

async function provision(slug: string): Promise<string> {
  const lifecycle = new LifecycleService(prisma as never, new AuditService(prisma as never));
  return lifecycle.provision(userId, await programId(slug));
}
async function setBalance(evalId: string, balance: number): Promise<void> {
  const acc = await prisma.evalAccount.findUniqueOrThrow({ where: { id: evalId } });
  await prisma.tradingAccount.update({ where: { id: acc.simAccountId! }, data: { balance } });
}

describe('lifecycle scenarios (end-to-end)', () => {
  it('daily-loss breach → BREACHED with immutable evidence', async () => {
    const id = await provision('fut-eval-50k'); // $50k, daily loss $1,000, anchor session-start = 50,000
    await setBalance(id, 48000); // equity 48,000 < floor 49,000 → breach
    await evaluation.enforce(id);

    const acc = await prisma.evalAccount.findUniqueOrThrow({ where: { id }, include: { breaches: true, simAccount: true } });
    expect(acc.status).toBe('BREACHED');
    expect(acc.simAccount?.status).toBe('READONLY');
    expect(acc.breaches).toHaveLength(1);
    expect(acc.breaches[0].ruleType).toBe('max_daily_loss');

    // Evidence is immutable.
    await expect(prisma.breachRecord.update({ where: { id: acc.breaches[0].id }, data: { observedValue: 0 } })).rejects.toThrow(/immutable/i);
    await expect(prisma.breachRecord.delete({ where: { id: acc.breaches[0].id } })).rejects.toThrow(/immutable/i);
  });

  it('trailing-DD breach (intraday, lock + $100 buffer)', async () => {
    const id = await provision('fut-eval-150k'); // trailing $4,500 intraday, lock +100
    // watermark 156,000 → raw floor 151,500 ≥ 150,100 → locked at 150,100; equity 150,000 < 150,100.
    await prisma.evalAccount.update({ where: { id }, data: { watermark: 156000, dayAnchorBalance: 150000, dayAnchorEquity: 150000 } });
    await setBalance(id, 150000);
    await evaluation.enforce(id);

    const acc = await prisma.evalAccount.findUniqueOrThrow({ where: { id }, include: { breaches: true } });
    expect(acc.status).toBe('BREACHED');
    expect(acc.breaches[0].ruleType).toBe('trailing_max_drawdown');
  });

  it('profit target + min-days → phase pass → FUNDED (1-step)', async () => {
    const id = await provision('fx-1step-50k'); // target 10% ($5k), min 4 days, funds on pass
    const acc0 = await prisma.evalAccount.findUniqueOrThrow({ where: { id } });
    // 4 trades on 4 distinct days summing to +$5,000 (balance 55,000 = target).
    const now = Date.now();
    for (let d = 0; d < 4; d++) {
      await prisma.trade.create({
        data: { accountId: acc0.simAccountId!, instrumentId: (await prisma.instrument.findFirstOrThrow({ where: { symbol: 'EURUSD' } })).id, kind: 'CLOSE', side: 'BUY', lots: '1', price: '0', pnl: '1250', executedAt: new Date(now - (4 - d) * 86_400_000 + 3_600_000) },
      });
    }
    await setBalance(id, 55000);
    await evaluation.enforce(id);

    const acc = await prisma.evalAccount.findUniqueOrThrow({ where: { id }, include: { phaseResults: true, certificates: true, simAccount: true } });
    expect(acc.status).toBe('FUNDED_ACTIVE');
    expect(acc.phaseResults.some((p) => p.outcome === 'PASSED')).toBe(true);
    expect(acc.certificates.some((c) => c.type === 'FUNDED')).toBe(true);
    expect(Number(acc.simAccount?.balance)).toBe(50000); // sim reset for the funded stage
  });

  it('the ledger was never touched by any of it (sim is game state)', async () => {
    expect(await prisma.journalLine.count()).toBe(0);
    expect(await prisma.journalEntry.count()).toBe(0);
  });
});
