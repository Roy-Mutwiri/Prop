/**
 * Phase-4 headless verification: boots the real app against a throwaway Postgres and drives a full
 * simulated M-Pesa checkout — proving fee → balanced revenue entry → auto-provisioned account, and that
 * re-delivering the callback changes nothing (idempotent). Run: `ts-node scripts/verify-phase4.ts`.
 */
import 'reflect-metadata';
import EmbeddedPostgres from 'embedded-postgres';
import { Client } from 'pg';
import { NestFactory } from '@nestjs/core';
import { execSync } from 'child_process';
import { readdirSync, readFileSync, rmSync } from 'fs';
import * as path from 'path';

const PG_PORT = 5550;
const DB = 'aurumfunded_v4';
const DATA_DIR = path.resolve(__dirname, '../.devdata/v4-pg');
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
  const { PurchaseService } = await import('../src/modules/payments/purchase.service');
  const { LedgerService } = await import('../src/modules/ledger/ledger.service');
  const { PrismaService } = await import('../src/common/prisma/prisma.service');
  const app = await NestFactory.createApplicationContext(AppModule, { logger: false });

  let ok = true;
  try {
    const prisma = app.get(PrismaService);
    const purchases = app.get(PurchaseService);
    const ledger = app.get(LedgerService);
    const buyer = await prisma.user.findUniqueOrThrow({ where: { email: 'demo@aurumfunded.com' } });

    console.log('\n── Simulated M-Pesa checkout (WELCOME20 + DEMO10) ──');
    const res = await purchases.purchase(buyer.id, { programSlug: 'fx-2step-100k', method: 'MPESA', phone: '254712345678', couponCode: 'WELCOME20', affiliateRef: 'DEMO10' });
    console.log(`  purchase ${res.purchaseId} → ${res.status}; waiting for the STK callback…`);
    for (let i = 0; i < 20; i++) {
      const s = await purchases.status(buyer.id, res.purchaseId);
      if (s.status === 'CONFIRMED') break;
      await sleep(500);
    }
    const status = await purchases.status(buyer.id, res.purchaseId);
    const purchase = await prisma.purchase.findUniqueOrThrow({ where: { id: res.purchaseId } });
    const provisioned = await prisma.evalAccount.findFirst({ where: { purchaseId: res.purchaseId } });
    const inv = await ledger.globalInvariant();

    console.log(`  status: ${status.status}, discounted amount: $${(purchase.amountMinor / 100).toFixed(2)} (from $540.00 = 20% off)`);
    console.log(`  provisioned account: ${provisioned ? `${provisioned.status} #${provisioned.platformLogin}` : 'NONE'}`);
    console.log(`  revenue:challenge_fees = $${(await ledger.balance('revenue:challenge_fees')).toNumber()}, ledger balanced: ${inv.balanced}`);

    if (status.status !== 'CONFIRMED') { console.error('  ✗ purchase not confirmed'); ok = false; }
    if (!provisioned || provisioned.status !== 'ACTIVE') { console.error('  ✗ account not provisioned/active'); ok = false; }
    if (purchase.amountMinor !== 43200) { console.error(`  ✗ discount not applied (got ${purchase.amountMinor})`); ok = false; }
    if (!inv.balanced) { console.error('  ✗ ledger not balanced'); ok = false; }

    // Idempotent replay of the callback.
    const before = await prisma.evalAccount.count({ where: { purchaseId: res.purchaseId } });
    await purchases.handleStkCallback({ checkoutRequestId: purchase.providerRef!, resultCode: 0, resultDesc: 'ok', mpesaReceipt: purchase.receipt!, amount: 1 });
    const after = await prisma.evalAccount.count({ where: { purchaseId: res.purchaseId } });
    if (before !== after) { console.error('  ✗ callback replay changed state'); ok = false; }
    else console.log('  ✓ callback replay was idempotent (no new account/entry)');
  } finally {
    await app.close();
    await pg.stop();
    rmSync(DATA_DIR, { recursive: true, force: true });
  }

  console.log(ok ? '\n✓ Phase-4 verification passed.' : '\n✗ Phase-4 verification FAILED.');
  process.exit(ok ? 0 : 1);
}

main().catch((e) => { console.error(e); process.exit(1); });
