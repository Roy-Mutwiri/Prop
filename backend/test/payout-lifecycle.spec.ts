/**
 * The Phase-5 core acceptance, end-to-end on a throwaway Postgres: a funded account →
 * request → KYC gate → maker-checker (two DISTINCT staff) → execute → PAID, with the sim balance reset
 * to initial and the ledger correct at every step. Also proves two-person enforcement and the
 * dual-approval breach override. Real money only touches the ledger on approval.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import EmbeddedPostgres from 'embedded-postgres';
import { Client } from 'pg';
import { PrismaClient } from '@prisma/client';
import { execSync } from 'child_process';
import { readdirSync, readFileSync, rmSync } from 'fs';
import * as path from 'path';
import { AuditService } from '../src/modules/audit/audit.service';
import { LedgerService } from '../src/modules/ledger/ledger.service';
import { LifecycleService } from '../src/modules/evaluations/lifecycle.service';
import { TradingService } from '../src/modules/trading/trading.service';
import { BreachService } from '../src/modules/evaluations/breach.service';
import { EvaluationService } from '../src/modules/evaluations/evaluation.service';
import { PayoutService } from '../src/modules/payouts/payout.service';
import { KycService } from '../src/modules/kyc/kyc.service';
import { AdminService } from '../src/modules/admin/admin.service';

const PORT = 5551;
const DB = 'aurumfunded_p5';
const DATA_DIR = path.resolve(__dirname, '../.devdata/p5-pg');
const URL = `postgresql://postgres:postgres@localhost:${PORT}/${DB}?schema=public`;
const SQL_DIR = path.resolve(__dirname, '../prisma/sql');
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

let pg: EmbeddedPostgres;
let prisma: PrismaClient;
let payout: PayoutService;
let kyc: KycService;
let ledger: LedgerService;
let admin: AdminService;
let traderId: string, paymentsId: string, complianceId: string, riskAId: string, riskBId: string;

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const marketStub: any = { getInstrument: () => undefined, getQuote: async () => null, getConvRate: async () => 1, listInstruments: () => [] };
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const config: any = { get: (k: string, d?: unknown) => (k === 'USD_KES_RATE' ? 130 : k === 'MIN_PAYOUT_USD' ? 50 : d) };

beforeAll(async () => {
  rmSync(DATA_DIR, { recursive: true, force: true });
  pg = new EmbeddedPostgres({ databaseDir: DATA_DIR, user: 'postgres', password: 'postgres', port: PORT, persistent: false });
  await pg.initialise();
  await pg.start();
  const adminCl = pg.getPgClient();
  await adminCl.connect();
  await adminCl.query(`CREATE DATABASE ${DB} WITH ENCODING 'UTF8' LC_COLLATE 'C' LC_CTYPE 'C' TEMPLATE template0`);
  await adminCl.end();

  execSync('npx prisma db push --skip-generate --accept-data-loss', { stdio: 'inherit', env: { ...process.env, DATABASE_URL: URL } });
  const trig = new Client({ connectionString: URL });
  await trig.connect();
  for (const f of readdirSync(SQL_DIR).filter((x) => x.endsWith('.sql')).sort()) await trig.query(readFileSync(path.join(SQL_DIR, f), 'utf8'));
  await trig.end();
  execSync('npx ts-node --transpile-only prisma/seed.ts', { stdio: 'inherit', env: { ...process.env, DATABASE_URL: URL } });

  prisma = new PrismaClient({ datasources: { db: { url: URL } } });
  const audit = new AuditService(prisma as never);
  ledger = new LedgerService(prisma as never);
  const lifecycle = new LifecycleService(prisma as never, audit);
  const trading = new TradingService(prisma as never, marketStub, audit);
  const breach = new BreachService(prisma as never, trading, lifecycle, audit);
  const evaluation = new EvaluationService(prisma as never, trading, marketStub, breach, lifecycle);
  payout = new PayoutService(prisma as never, config, ledger, audit, lifecycle, evaluation);
  kyc = new KycService(prisma as never, audit, payout);
  admin = new AdminService(prisma as never, ledger, audit, lifecycle);

  const mk = async (email: string, role: 'CLIENT' | 'PAYMENTS' | 'COMPLIANCE' | 'RISK') => (await prisma.user.create({ data: { email, passwordHash: 'x', role } })).id;
  traderId = await mk('trader5@a.com', 'CLIENT');
  paymentsId = await mk('pay5@a.com', 'PAYMENTS');
  complianceId = await mk('comp5@a.com', 'COMPLIANCE');
  riskAId = await mk('riskA@a.com', 'RISK');
  riskBId = await mk('riskB@a.com', 'RISK');
}, 180_000);

afterAll(async () => {
  await sleep(2300); // let any simulated-rail timers fire (they no-op on the unique key) before disconnect
  await prisma?.$disconnect();
  await pg?.stop();
  rmSync(DATA_DIR, { recursive: true, force: true });
});

async function fundedAccount(net: number): Promise<{ evalAccountId: string; simId: string; size: number }> {
  const programId = (await prisma.program.findUniqueOrThrow({ where: { slug: 'fx-1step-50k' } })).id; // split 90%
  const id = await new LifecycleService(prisma as never, new AuditService(prisma as never)).provision(traderId, programId);
  const acc = await prisma.evalAccount.findUniqueOrThrow({ where: { id } });
  const size = 50000;
  await prisma.evalAccount.update({ where: { id }, data: { status: 'FUNDED_ACTIVE', phaseIndex: 1 } });
  await prisma.tradingAccount.update({ where: { id: acc.simAccountId! }, data: { balance: size + net } });
  return { evalAccountId: id, simId: acc.simAccountId!, size };
}

describe('payout lifecycle', () => {
  it('funded → request → KYC → maker-checker → paid → sim reset, ledger correct throughout', async () => {
    const { evalAccountId, simId, size } = await fundedAccount(5000); // net $5,000 → payable $4,500 (90%)

    // Eligibility math.
    const el = await payout.eligibility(traderId, evalAccountId);
    expect(el.eligible).toBe(true);
    expect(el.netProfitMinor).toBe(500000);
    expect(el.payableMinor).toBe(450000); // 5000 × 90%

    // Request → KYC gate.
    const req = await payout.request(traderId, evalAccountId, 'MPESA', '254712345678');
    expect(req.status).toBe('KYC_REQUIRED');
    expect((await prisma.evalAccount.findUniqueOrThrow({ where: { id: evalAccountId } })).status).toBe('PAYOUT_REQUESTED');

    // KYC submit + compliance approve → payout released to UNDER_REVIEW.
    await kyc.submit(traderId, { legalName: 'Trader Five', documents: ['ID_FRONT', 'SELFIE'] });
    await kyc.review(traderId, 'APPROVED', 'looks good', complianceId);
    const payoutId = (await prisma.payout.findFirstOrThrow({ where: { userId: traderId } })).id;
    expect((await prisma.payout.findUniqueOrThrow({ where: { id: payoutId } })).status).toBe('UNDER_REVIEW');

    // Maker-checker: prepare (payments), then approve must be a DIFFERENT person.
    await payout.prepare(payoutId, paymentsId);
    await expect(payout.approve(payoutId, paymentsId)).rejects.toThrow(/different person/i);
    await payout.approve(payoutId, complianceId);
    expect((await prisma.payout.findUniqueOrThrow({ where: { id: payoutId } })).status).toBe('APPROVED');
    // Approval posts the liability.
    expect((await ledger.balance('liability:trader_payout_payable')).toNumber()).toBe(4500);
    expect((await ledger.balance('expense:trader_payouts')).toNumber()).toBe(-4500); // expense = debit-normal
    expect((await ledger.globalInvariant()).balanced).toBe(true);

    // Execute the rail → PROCESSING; settle via the (simulated) result callback → PAID.
    await payout.execute(payoutId, paymentsId);
    const providerRef = (await prisma.payout.findUniqueOrThrow({ where: { id: payoutId } })).providerRef!;
    await payout.handleRailResult(providerRef, true);

    const paid = await prisma.payout.findUniqueOrThrow({ where: { id: payoutId }, include: { evalAccount: true } });
    expect(paid.status).toBe('PAID');
    expect(paid.evalAccount.status).toBe('FUNDED_ACTIVE'); // account returns to funded
    // Sim balance reset to the starting balance (game state).
    expect(Number((await prisma.tradingAccount.findUniqueOrThrow({ where: { id: simId } })).balance)).toBe(size);
    // Liability settled to zero; a PAYOUT certificate issued; ledger balanced.
    expect((await ledger.balance('liability:trader_payout_payable')).toNumber()).toBe(0);
    expect(await prisma.certificate.count({ where: { evalAccountId, type: 'PAYOUT' } })).toBe(1);
    expect((await ledger.globalInvariant()).balanced).toBe(true);
    // Idempotent replay of the rail result changes nothing.
    await payout.handleRailResult(providerRef, true);
    expect((await ledger.balance('liability:trader_payout_payable')).toNumber()).toBe(0);
  });

  it('breach override needs two distinct approvers', async () => {
    const programId = (await prisma.program.findUniqueOrThrow({ where: { slug: 'fut-eval-50k' } })).id;
    const id = await new LifecycleService(prisma as never, new AuditService(prisma as never)).provision(traderId, programId);
    const acc = await prisma.evalAccount.findUniqueOrThrow({ where: { id } });
    await prisma.evalAccount.update({ where: { id }, data: { status: 'BREACHED' } });
    await prisma.tradingAccount.update({ where: { id: acc.simAccountId! }, data: { status: 'READONLY' } });
    const breach = await prisma.breachRecord.create({ data: { evalAccountId: id, ruleType: 'max_daily_loss', threshold: 1000, observedValue: 1200, equitySnapshot: 48700, openPositions: [], evidence: {} } });

    const { overrideId } = await admin.requestOverride(breach.id, 'connectivity outage — verified', riskAId);
    await expect(admin.approveOverride(overrideId, riskAId)).rejects.toThrow(/different approver/i);
    await admin.approveOverride(overrideId, riskBId);

    expect((await prisma.evalAccount.findUniqueOrThrow({ where: { id } })).status).toBe('ACTIVE');
    expect((await prisma.tradingAccount.findUniqueOrThrow({ where: { id: acc.simAccountId! } })).status).toBe('ACTIVE');
  });

  it('ledger global invariant holds after the whole run', async () => {
    expect((await ledger.globalInvariant()).balanced).toBe(true);
  });
});
