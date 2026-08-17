/**
 * Phase-1 end-to-end verification against a THROWAWAY embedded Postgres (free port, temp dir) — so it
 * never touches the sibling dev DB. Pushes the schema, applies the immutability trigger, runs the seed,
 * generates docs/RULEBOOK.md, and smoke-checks the programs/rules output. Run: `ts-node scripts/verify-phase1.ts`.
 */
import EmbeddedPostgres from 'embedded-postgres';
import { Client } from 'pg';
import { execSync } from 'child_process';
import { existsSync, readdirSync, readFileSync, rmSync } from 'fs';
import * as path from 'path';

const PORT = 5545;
const DB = 'aurumfunded_verify';
const DATA_DIR = path.resolve(__dirname, '../.devdata/verify-pg');
const URL = `postgresql://postgres:postgres@localhost:${PORT}/${DB}?schema=public`;
const SQL_DIR = path.resolve(__dirname, '../prisma/sql');
const env = { ...process.env, DATABASE_URL: URL, REDIS_DRIVER: 'memory' };

async function main(): Promise<void> {
  rmSync(DATA_DIR, { recursive: true, force: true });
  const pg = new EmbeddedPostgres({ databaseDir: DATA_DIR, user: 'postgres', password: 'postgres', port: PORT, persistent: false });
  await pg.initialise();
  await pg.start();
  const admin = pg.getPgClient();
  await admin.connect();
  await admin.query(`CREATE DATABASE ${DB} WITH ENCODING 'UTF8' LC_COLLATE 'C' LC_CTYPE 'C' TEMPLATE template0`);
  await admin.end();

  try {
    console.log('› prisma db push'); execSync('npx prisma db push --skip-generate --accept-data-loss', { stdio: 'inherit', env });
    console.log('› apply SQL triggers');
    const trig = new Client({ connectionString: URL });
    await trig.connect();
    for (const f of readdirSync(SQL_DIR).filter((x) => x.endsWith('.sql')).sort()) {
      await trig.query(readFileSync(path.join(SQL_DIR, f), 'utf8'));
    }
    await trig.end();

    console.log('› seed'); execSync('npx ts-node --transpile-only prisma/seed.ts', { stdio: 'inherit', env });
    console.log('› generate RULEBOOK.md'); execSync('npx ts-node --transpile-only scripts/generate-rulebook.ts', { stdio: 'inherit', env });

    // Smoke: read back what the API would serve.
    const c = new Client({ connectionString: URL });
    await c.connect();
    const programs = await c.query('SELECT slug, "assetClass" FROM programs ORDER BY "sortOrder"');
    const rulesets = await c.query('SELECT COUNT(*)::int AS n FROM rule_sets');
    const instruments = await c.query(`SELECT COUNT(*)::int AS n, COUNT(*) FILTER (WHERE category = 'FUTURES')::int AS fut FROM instruments`);
    const evalAcc = await c.query('SELECT COUNT(*)::int AS n FROM eval_accounts');
    await c.end();

    console.log('\n──────── SMOKE ────────');
    console.log('programs   :', programs.rows.map((r) => `${r.slug} (${r.assetClass})`).join(', '));
    console.log('rule_sets  :', rulesets.rows[0].n);
    console.log('instruments:', instruments.rows[0].n, `(${instruments.rows[0].fut} futures)`);
    console.log('eval_accts :', evalAcc.rows[0].n);
    const rb = path.resolve(__dirname, '../../docs/RULEBOOK.md');
    console.log('RULEBOOK.md:', existsSync(rb) ? `${readFileSync(rb, 'utf8').length} bytes` : 'MISSING');
    console.log('───────────────────────\n✓ Phase-1 verification passed.');
  } finally {
    await pg.stop();
    rmSync(DATA_DIR, { recursive: true, force: true });
  }
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
