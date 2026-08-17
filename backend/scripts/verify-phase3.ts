/**
 * Phase-3 headless verification: boots the real app against a throwaway Postgres, then computes live
 * objectives for the three seeded demo accounts — proving the dashboard API end-to-end: a live
 * mid-challenge account with target progress, a BREACHED account with immutable evidence, and a FUNDED
 * account with payout-eligibility math. Confirms the ledger stayed at 0 lines. Run: `ts-node scripts/verify-phase3.ts`.
 */
import 'reflect-metadata';
import EmbeddedPostgres from 'embedded-postgres';
import { Client } from 'pg';
import { NestFactory } from '@nestjs/core';
import { execSync } from 'child_process';
import { readdirSync, readFileSync, rmSync } from 'fs';
import * as path from 'path';

const PG_PORT = 5548;
const DB = 'aurumfunded_v3';
const DATA_DIR = path.resolve(__dirname, '../.devdata/v3-pg');
const URL = `postgresql://postgres:postgres@localhost:${PG_PORT}/${DB}?schema=public`;
const SQL_DIR = path.resolve(__dirname, '../prisma/sql');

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
  const { EvaluationService } = await import('../src/modules/evaluations/evaluation.service');
  const { PrismaService } = await import('../src/common/prisma/prisma.service');
  const app = await NestFactory.createApplicationContext(AppModule, { logger: false });

  let ok = true;
  try {
    const prisma = app.get(PrismaService);
    const evaluation = app.get(EvaluationService);
    const demo = await prisma.user.findUniqueOrThrow({ where: { email: 'demo@aurumfunded.com' } });
    const accounts = await prisma.evalAccount.findMany({ where: { userId: demo.id } });

    console.log('\n── Objectives for the seeded demo accounts ──');
    let sawActive = false, sawBreached = false, sawFundedPayout = false;
    for (const acc of accounts) {
      const o = await evaluation.computeObjectives(demo.id, acc.id);
      const target = o.results.find((r) => r.kind === 'target');
      console.log(`  ${o.program.slug.padEnd(14)} ${o.status.padEnd(14)} equity ${o.equity}  ${target ? `target ${target.observed}/${target.threshold}` : ''} ${o.payout ? `payout $${o.payout.payable}` : ''}`);
      if (o.status === 'ACTIVE' && target && target.observed > 0) sawActive = true;
      if (o.status === 'BREACHED') {
        sawBreached = true;
        const br = await prisma.breachRecord.findFirstOrThrow({ where: { evalAccountId: acc.id } });
        try {
          await prisma.breachRecord.update({ where: { id: br.id }, data: { observedValue: 0 } });
          console.error('  ✗ breach evidence was mutable!');
          ok = false;
        } catch { /* expected — immutable */ }
      }
      if (o.status === 'FUNDED_ACTIVE' && o.payout && o.payout.payable > 0) sawFundedPayout = true;
    }

    const ledgerLines = await prisma.journalLine.count();
    console.log('\n── checks ──');
    console.log(`  active mid-challenge w/ progress : ${sawActive ? '✓' : '✗'}`);
    console.log(`  breached w/ immutable evidence   : ${sawBreached ? '✓' : '✗'}`);
    console.log(`  funded w/ payout math            : ${sawFundedPayout ? '✓' : '✗'}`);
    console.log(`  ledger journal lines (must be 0) : ${ledgerLines}`);
    ok = ok && sawActive && sawBreached && sawFundedPayout && ledgerLines === 0;
  } finally {
    await app.close();
    await pg.stop();
    rmSync(DATA_DIR, { recursive: true, force: true });
  }

  console.log(ok ? '\n✓ Phase-3 verification passed.' : '\n✗ Phase-3 verification FAILED.');
  process.exit(ok ? 0 : 1);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
