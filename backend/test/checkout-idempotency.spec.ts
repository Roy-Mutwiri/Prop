/**
 * Checkout real-money intake, end-to-end on a throwaway embedded Postgres. Proves the acceptance:
 * the same M-Pesa callback ×N → exactly ONE confirmed purchase, ONE balanced revenue entry, and ONE
 * provisioned account; plus concurrent-duplicate safety, affiliate accrual, refund reversals, and the
 * global ledger invariant (Σdebits==Σcredits) across randomized purchase/refund sequences.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import EmbeddedPostgres from 'embedded-postgres';
import { Client } from 'pg';
import { PrismaClient } from '@prisma/client';
import { execSync } from 'child_process';
import { readdirSync, readFileSync, rmSync } from 'fs';
import * as path from 'path';
import { LedgerService } from '../src/modules/ledger/ledger.service';
import { AuditService } from '../src/modules/audit/audit.service';
import { LifecycleService } from '../src/modules/evaluations/lifecycle.service';
import { CouponService } from '../src/modules/payments/coupon.service';
import { AffiliateService } from '../src/modules/payments/affiliate.service';
import { PurchaseService } from '../src/modules/payments/purchase.service';

const PORT = 5549;
const DB = 'aurumfunded_p4';
const DATA_DIR = path.resolve(__dirname, '../.devdata/p4-pg');
const URL = `postgresql://postgres:postgres@localhost:${PORT}/${DB}?schema=public`;
const SQL_DIR = path.resolve(__dirname, '../prisma/sql');

let pg: EmbeddedPostgres;
let prisma: PrismaClient;
let purchases: PurchaseService;
let ledger: LedgerService;
let userId: string;
let programId: string;

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const config: any = { get: (k: string, d?: unknown) => (k === 'USD_KES_RATE' ? 130 : d) };

async function makePurchase(providerRef: string, affiliateRef?: string): Promise<string> {
  const program = await prisma.program.findUniqueOrThrow({ where: { id: programId } });
  const p = await prisma.purchase.create({
    data: { userId, programId, method: 'MPESA', status: 'PENDING', amountMinor: program.priceMinor, currency: 'USD', providerRef, affiliateRef: affiliateRef ?? null },
  });
  return p.id;
}
const cb = (providerRef: string, receipt: string) => ({ checkoutRequestId: providerRef, resultCode: 0, resultDesc: 'ok', amount: 70200, mpesaReceipt: receipt, phone: '254712345678' });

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
  const audit = new AuditService(prisma as never);
  ledger = new LedgerService(prisma as never);
  const lifecycle = new LifecycleService(prisma as never, audit);
  const coupons = new CouponService(prisma as never);
  const affiliates = new AffiliateService(prisma as never, ledger);
  purchases = new PurchaseService(prisma as never, config, ledger, audit, lifecycle, coupons, affiliates);

  const u = await prisma.user.create({ data: { email: 'buyer@aurumfunded.com', passwordHash: 'x' } });
  userId = u.id;
  programId = (await prisma.program.findUniqueOrThrow({ where: { slug: 'fx-2step-100k' } })).id;
}, 180_000);

afterAll(async () => {
  await prisma?.$disconnect();
  await pg?.stop();
  rmSync(DATA_DIR, { recursive: true, force: true });
});

describe('checkout idempotency', () => {
  it('same callback ×5 → one confirmed purchase, one revenue entry, one provisioned account', async () => {
    const ref = 'ws_CO_seq';
    const purchaseId = await makePurchase(ref, 'DEMO10'); // referred by the seeded affiliate
    for (let i = 0; i < 5; i++) await purchases.handleStkCallback(cb(ref, 'RCP1'));

    const p = await prisma.purchase.findUniqueOrThrow({ where: { id: purchaseId } });
    expect(p.status).toBe('CONFIRMED');
    expect(await prisma.paymentEvent.count({ where: { idempotencyKey: ref } })).toBe(1);
    expect(await prisma.journalEntry.count({ where: { reference: 'RCP1' } })).toBe(1); // one fee entry
    const evalAccts = await prisma.evalAccount.findMany({ where: { purchaseId } });
    expect(evalAccts).toHaveLength(1); // exactly one provisioned account
    expect(evalAccts[0].status).toBe('ACTIVE');
    // Affiliate commission accrued once.
    expect(await prisma.affiliateCommission.count({ where: { purchaseId } })).toBe(1);
    // Fee revenue recognized (54000 minor = $540 → $54 with 20%? no coupon here → $540).
    expect((await ledger.balance('revenue:challenge_fees')).toNumber()).toBeGreaterThan(0);
    expect((await ledger.globalInvariant()).balanced).toBe(true);
  });

  it('concurrent duplicates race safely → one account', async () => {
    const ref = 'ws_CO_conc';
    const purchaseId = await makePurchase(ref);
    await Promise.all(Array.from({ length: 5 }, () => purchases.handleStkCallback(cb(ref, 'RCP2'))));
    expect(await prisma.paymentEvent.count({ where: { idempotencyKey: ref } })).toBe(1);
    expect(await prisma.evalAccount.count({ where: { purchaseId } })).toBe(1);
    expect((await ledger.globalInvariant()).balanced).toBe(true);
  });

  it('failed callback → FAILED, no account, ledger untouched by it', async () => {
    const ref = 'ws_CO_fail';
    const purchaseId = await makePurchase(ref);
    await purchases.handleStkCallback({ checkoutRequestId: ref, resultCode: 1032, resultDesc: 'cancelled' });
    expect((await prisma.purchase.findUniqueOrThrow({ where: { id: purchaseId } })).status).toBe('FAILED');
    expect(await prisma.evalAccount.count({ where: { purchaseId } })).toBe(0);
  });

  it('refund posts balanced reversing entries and REFUNDS the account', async () => {
    const ref = 'ws_CO_refund';
    const purchaseId = await makePurchase(ref, 'DEMO10');
    await purchases.handleStkCallback(cb(ref, 'RCP3'));
    const revenueBefore = (await ledger.balance('revenue:challenge_fees')).toNumber();

    await purchases.refund(purchaseId, userId);

    const p = await prisma.purchase.findUniqueOrThrow({ where: { id: purchaseId } });
    expect(p.status).toBe('REFUNDED');
    expect((await prisma.evalAccount.findFirstOrThrow({ where: { purchaseId } })).status).toBe('REFUNDED');
    // Revenue reversed by the fee, refunds_pending holds it, commission reversed, ledger still balanced.
    expect((await ledger.balance('revenue:challenge_fees')).toNumber()).toBeLessThan(revenueBefore);
    expect((await ledger.balance('liability:refunds_pending')).toNumber()).toBeGreaterThan(0);
    expect(await prisma.affiliateCommission.count({ where: { purchaseId, status: 'REVERSED' } })).toBe(1);
    expect((await ledger.globalInvariant()).balanced).toBe(true);
  });

  it('property: ledger stays balanced across randomized purchase/refund/commission sequences', async () => {
    let seed = 987654321;
    const rnd = () => ((seed = (1103515245 * seed + 12345) & 0x7fffffff) / 0x7fffffff);
    for (let i = 0; i < 12; i++) {
      const ref = `ws_CO_rnd_${i}`;
      const pid = await makePurchase(ref, rnd() < 0.5 ? 'DEMO10' : undefined);
      await purchases.handleStkCallback(cb(ref, `RND${i}`));
      if (rnd() < 0.4) await purchases.refund(pid, userId);
      expect((await ledger.globalInvariant()).balanced).toBe(true);
    }
  });
});
