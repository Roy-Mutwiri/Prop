/**
 * Phase-5 headless verification: boots the real app against a throwaway Postgres and drives the full
 * payout lifecycle on the seeded FUNDED demo account with two DISTINCT staff — proving funded → request
 * → KYC → maker-checker → paid → sim reset, ledger balanced throughout. Run: `ts-node scripts/verify-phase5.ts`.
 */
import 'reflect-metadata';
import EmbeddedPostgres from 'embedded-postgres';
import { Client } from 'pg';
import { NestFactory } from '@nestjs/core';
import { execSync } from 'child_process';
import { readdirSync, readFileSync, rmSync } from 'fs';
import * as path from 'path';

const PG_PORT = 5552;
const DB = 'aurumfunded_v5';
const DATA_DIR = path.resolve(__dirname, '../.devdata/v5-pg');
const URL = `postgresql://postgres:postgres@localhost:${PG_PORT}/${DB}?schema=public`;
const SQL_DIR = path.resolve(__dirname, '../prisma/sql');
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function main(): Promise<void> {
  rmSync(DATA_DIR, { recursive: true, force: true });
  const pg = new EmbeddedPostgres({ databaseDir: DATA_DIR, user: 'postgres', password: 'postgres', port: PG_PORT, persistent: false });
  await pg.initialise();
  await pg.start();
  const admin = pg.getPgClient();
  await admin.connect();
  await admin.query(`CREATE DATABASE ${DB} WITH ENCODING 'UTF8' LC_COLLATE 'C' LC_CTYPE 'C' TEMPLATE template0`);
  await admin.end();

  const env = { ...process.env, DATABASE_URL: URL, REDIS_DRIVER: 'memory' };
  execSync('npx prisma db push --skip-generate --accept-data-loss', { stdio: 'inherit', env });
  const trig = new Client({ connectionString: URL });
  await trig.connect();
  for (const f of readdirSync(SQL_DIR).filter((x) => x.endsWith('.sql')).sort()) await trig.query(readFileSync(path.join(SQL_DIR, f), 'utf8'));
  await trig.end();
  execSync('npx ts-node --transpile-only prisma/seed.ts', { stdio: 'inherit', env });

  process.env.DATABASE_URL = URL;
  process.env.REDIS_DRIVER = 'memory';
  const { AppModule } = await import('../src/app.module');
  const { PayoutService } = await import('../src/modules/payouts/payout.service');
  const { KycService } = await import('../src/modules/kyc/kyc.service');
  const { LedgerService } = await import('../src/modules/ledger/ledger.service');
  const { PrismaService } = await import('../src/common/prisma/prisma.service');
  const app = await NestFactory.createApplicationContext(AppModule, { logger: false });

  let ok = true;
  try {
    const prisma = app.get(PrismaService);
    const payout = app.get(PayoutService);
    const kyc = app.get(KycService);
    const ledger = app.get(LedgerService);
    const email = async (e: string) => (await prisma.user.findUniqueOrThrow({ where: { email: e } })).id;
    const traderId = await email('demo@aurumfunded.com');
    const paymentsId = await email('payments@aurumfunded.com');
    const complianceId = await email('compliance@aurumfunded.com');
    const funded = await prisma.evalAccount.findFirstOrThrow({ where: { userId: traderId, status: 'FUNDED_ACTIVE' } });

    console.log('\n── Payout lifecycle (two distinct staff) ──');
    const el = await payout.eligibility(traderId, funded.id);
    console.log(`  eligibility: payable $${(el.payableMinor / 100).toFixed(2)} (net $${(el.netProfitMinor / 100).toFixed(2)} × ${el.splitPct}%), eligible=${el.eligible}`);
    const req = await payout.request(traderId, funded.id, 'MPESA', '254712345678');
    console.log(`  request → ${req.status}`);
    await kyc.review(traderId, 'APPROVED', 'verified', complianceId);
    const payoutId = req.payoutId;
    console.log(`  KYC approved → payout ${(await prisma.payout.findUniqueOrThrow({ where: { id: payoutId } })).status}`);
    await payout.prepare(payoutId, paymentsId);
    let twoPersonEnforced = false;
    try { await payout.approve(payoutId, paymentsId); } catch { twoPersonEnforced = true; }
    await payout.approve(payoutId, complianceId);
    console.log(`  prepared(payments) + approved(compliance); two-person enforced=${twoPersonEnforced}`);
    console.log(`  liability:trader_payout_payable = $${(await ledger.balance('liability:trader_payout_payable')).toNumber()}`);
    await payout.execute(payoutId, paymentsId);
    for (let i = 0; i < 12; i++) { if ((await prisma.payout.findUniqueOrThrow({ where: { id: payoutId } })).status === 'PAID') break; await sleep(500); }

    const paid = await prisma.payout.findUniqueOrThrow({ where: { id: payoutId } });
    const sim = await prisma.tradingAccount.findUniqueOrThrow({ where: { id: funded.simAccountId! } });
    const inv = await ledger.globalInvariant();
    console.log(`  status: ${paid.status}, sim balance reset to $${Number(sim.balance)} (start $${Number(sim.startingBalance)}), ledger balanced: ${inv.balanced}`);

    if (paid.status !== 'PAID') { console.error('  ✗ not paid'); ok = false; }
    if (!twoPersonEnforced) { console.error('  ✗ two-person rule not enforced'); ok = false; }
    if (Number(sim.balance) !== Number(sim.startingBalance)) { console.error('  ✗ sim not reset'); ok = false; }
    if ((await ledger.balance('liability:trader_payout_payable')).toNumber() !== 0) { console.error('  ✗ liability not settled'); ok = false; }
    if (!inv.balanced) { console.error('  ✗ ledger not balanced'); ok = false; }
    await sleep(300);
  } finally {
    await app.close();
    await pg.stop();
    rmSync(DATA_DIR, { recursive: true, force: true });
  }

  console.log(ok ? '\n✓ Phase-5 verification passed.' : '\n✗ Phase-5 verification FAILED.');
  process.exit(ok ? 0 : 1);
}

main().catch((e) => { console.error(e); process.exit(1); });
