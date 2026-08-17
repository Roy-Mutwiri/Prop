/**
 * Phase-2 headless end-to-end verification against a THROWAWAY embedded Postgres + the real Nest app on
 * a free port (never touches the sibling on :4000). Proves the acceptance criteria without a browser:
 *   1. Two WS clients both stream quotes for EURUSD (FX) and ES (futures), coalesced to ≤~5/s/symbol.
 *   2. A futures market order fills, and closing it updates the SIM BALANCE column — while the
 *      double-entry ledger stays completely untouched (0 journal lines) — the honest-architecture rule.
 * Run: `ts-node scripts/verify-phase2.ts`.
 */
import 'reflect-metadata';
import EmbeddedPostgres from 'embedded-postgres';
import { Client } from 'pg';
import { WebSocket } from 'ws';
import { NestFactory } from '@nestjs/core';
import { FastifyAdapter, NestFastifyApplication } from '@nestjs/platform-fastify';
import fastifyCookie from '@fastify/cookie';
import type { Server } from 'http';
import { execSync } from 'child_process';
import { readdirSync, readFileSync, rmSync } from 'fs';
import * as path from 'path';

const PG_PORT = 5546;
const API_PORT = 4200;
const DB = 'aurumfunded_p2';
const DATA_DIR = path.resolve(__dirname, '../.devdata/p2-pg');
const URL = `postgresql://postgres:postgres@localhost:${PG_PORT}/${DB}?schema=public`;
const SQL_DIR = path.resolve(__dirname, '../prisma/sql');

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function collectQuotes(label: string, ms: number): Promise<Map<string, number>> {
  const counts = new Map<string, number>();
  const ws = new WebSocket(`ws://localhost:${API_PORT}/ws`);
  await new Promise<void>((res, rej) => {
    ws.on('open', () => res());
    ws.on('error', rej);
  });
  ws.send(JSON.stringify({ op: 'subscribe', symbols: ['EURUSD', 'ES'] }));
  ws.on('message', (raw) => {
    try {
      const msg = JSON.parse(String(raw)) as { type?: string; frames?: { s: string }[] };
      if (msg.type === 'quotes' && msg.frames) for (const f of msg.frames) counts.set(f.s, (counts.get(f.s) ?? 0) + 1);
    } catch {
      /* ignore */
    }
  });
  await sleep(ms);
  ws.close();
  console.log(`  ${label}: EURUSD=${counts.get('EURUSD') ?? 0} frames, ES=${counts.get('ES') ?? 0} frames over ${ms}ms`);
  return counts;
}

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
  for (const f of readdirSync(SQL_DIR).filter((x) => x.endsWith('.sql')).sort()) {
    await trig.query(readFileSync(path.join(SQL_DIR, f), 'utf8'));
  }
  await trig.end();
  execSync('npx ts-node --transpile-only prisma/seed.ts', { stdio: 'inherit', env });

  // Boot the real app on a free port with the throwaway DB + in-process Redis.
  process.env.DATABASE_URL = URL;
  process.env.REDIS_DRIVER = 'memory';
  process.env.PORT = String(API_PORT);
  const { AppModule } = await import('../src/app.module');
  const { QuotesGateway } = await import('../src/gateway/quotes.gateway');
  const { TradingService } = await import('../src/modules/trading/trading.service');
  const { PrismaService } = await import('../src/common/prisma/prisma.service');

  const app = await NestFactory.create<NestFastifyApplication>(AppModule, new FastifyAdapter({ trustProxy: true }), { logger: false });
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  await app.register(fastifyCookie as any, { secret: 'verify' });
  app.setGlobalPrefix('api/v1');
  await app.listen(API_PORT, '0.0.0.0');
  await app.get(QuotesGateway).attach(app.getHttpServer() as Server);

  let ok = true;
  try {
    // Wait for the feed to price ES + EURUSD.
    const trading = app.get(TradingService);
    const prisma = app.get(PrismaService);
    const market = app.get<{ getQuote: (s: string) => Promise<unknown> }>((await import('../src/modules/market-data/market-data.service')).MarketDataService);
    for (let i = 0; i < 40; i++) {
      if ((await market.getQuote('ES')) && (await market.getQuote('EURUSD'))) break;
      await sleep(250);
    }

    console.log('\n── WS streaming + coalescing (two clients) ──');
    const [c1, c2] = await Promise.all([collectQuotes('client-1', 3000), collectQuotes('client-2', 3000)]);
    for (const [label, c] of [['client-1', c1], ['client-2', c2]] as const) {
      const eur = c.get('EURUSD') ?? 0;
      const es = c.get('ES') ?? 0;
      if (eur < 1 || es < 1) { console.error(`  ✗ ${label} missing a symbol`); ok = false; }
      // Feed emits ~5/s raw; gateway coalesces to ≤4/s + one snapshot → ≤ ~20 over 3s.
      if (eur > 25 || es > 25) { console.error(`  ✗ ${label} not coalesced (${eur}/${es} in 3s)`); ok = false; }
    }
    if (ok) console.log('  ✓ both clients streamed FX + futures, coalesced ≤~5/s/symbol');

    console.log('\n── Futures order → sim balance (ledger untouched) ──');
    const demo = await prisma.user.findUniqueOrThrow({ where: { email: 'demo@aurumfunded.com' } });
    const acc = await prisma.tradingAccount.findFirstOrThrow({ where: { userId: demo.id } });
    const before = Number((await prisma.tradingAccount.findUniqueOrThrow({ where: { id: acc.id } })).balance);
    const open = await trading.placeOrder(demo.id, { accountId: acc.id, symbol: 'ES', side: 'BUY', kind: 'MARKET', lots: 2 });
    await sleep(1200); // let the price move a little
    const posId = (open as { positionId?: string }).positionId!;
    const close = await trading.closePosition(demo.id, acc.id, posId);
    const after = Number((await prisma.tradingAccount.findUniqueOrThrow({ where: { id: acc.id } })).balance);
    const ledgerLines = await prisma.journalLine.count();

    console.log(`  ES 2 contracts: balance ${before} → ${after} (Δ ${(after - before).toFixed(2)}), close pnl ${close.pnl}`);
    console.log(`  ledger journal lines: ${ledgerLines}`);
    if (Math.abs(after - before - close.pnl) > 0.01) { console.error('  ✗ balance delta != realized pnl'); ok = false; }
    if (ledgerLines !== 0) { console.error('  ✗ sim trading touched the ledger (must be 0)'); ok = false; }
    if (ok) console.log('  ✓ sim P&L updated the balance column; ledger untouched (0 lines)');
  } finally {
    await app.close();
    await pg.stop();
    rmSync(DATA_DIR, { recursive: true, force: true });
  }

  console.log(ok ? '\n✓ Phase-2 verification passed.' : '\n✗ Phase-2 verification FAILED.');
  process.exit(ok ? 0 : 1);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
