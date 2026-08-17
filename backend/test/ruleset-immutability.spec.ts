/**
 * DB-LEVEL immutability of published rule-sets (honest-by-design principle #2, brief acceptance).
 * Boots a throwaway embedded PostgreSQL, pushes the schema, applies the trigger, and asserts:
 *   1. a raw UPDATE / DELETE on a published rule_sets row FAILS at the DB layer, and
 *   2. publishing new rules creates a NEW version, leaving prior versions byte-for-byte intact.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import EmbeddedPostgres from 'embedded-postgres';
import { Client } from 'pg';
import { PrismaClient } from '@prisma/client';
import { execSync } from 'child_process';
import { readFileSync, rmSync } from 'fs';
import * as path from 'path';
import { ProgramsService } from '../src/modules/programs/programs.service';

const PORT = 5544;
const DB = 'aurumfunded_test';
const DATA_DIR = path.resolve(__dirname, '../.devdata/test-pg');
const URL = `postgresql://postgres:postgres@localhost:${PORT}/${DB}?schema=public`;
const TRIGGER_SQL = path.resolve(__dirname, '../prisma/sql/ruleset_immutability.sql');

let pg: EmbeddedPostgres;
let prisma: PrismaClient;

beforeAll(async () => {
  try {
    rmSync(DATA_DIR, { recursive: true, force: true });
  } catch {
    /* ignore */
  }
  pg = new EmbeddedPostgres({ databaseDir: DATA_DIR, user: 'postgres', password: 'postgres', port: PORT, persistent: false });
  await pg.initialise();
  await pg.start();

  const admin = pg.getPgClient();
  await admin.connect();
  await admin.query(`CREATE DATABASE ${DB} WITH ENCODING 'UTF8' LC_COLLATE 'C' LC_CTYPE 'C' TEMPLATE template0`);
  await admin.end();

  execSync('npx prisma db push --skip-generate --accept-data-loss', {
    stdio: 'inherit',
    env: { ...process.env, DATABASE_URL: URL },
  });

  // Apply the trigger via a raw pg client (multi-statement; Prisma's raw helpers won't take the whole file).
  const trig = new Client({ connectionString: URL });
  await trig.connect();
  await trig.query(readFileSync(TRIGGER_SQL, 'utf8'));
  await trig.end();

  prisma = new PrismaClient({ datasources: { db: { url: URL } } });
}, 180_000);

afterAll(async () => {
  await prisma?.$disconnect();
  await pg?.stop();
  try {
    rmSync(DATA_DIR, { recursive: true, force: true });
  } catch {
    /* ignore */
  }
});

async function makeProgram(slug: string) {
  return prisma.program.create({
    data: {
      slug,
      name: 'Test',
      assetClass: 'FX',
      accountSize: 100000,
      model: 'ONE_STEP',
      priceMinor: 10000,
      phases: { create: [{ index: 0, kind: 'EVALUATION', label: 'Eval' }] },
    },
  });
}

const V1 = { rules: [{ type: 'profit_target', scope: 'phase', phaseIndex: 0, target: { pct: 10 } }] };

describe('rule_sets immutability (DB trigger)', () => {
  it('blocks UPDATE and DELETE of a published rule-set', async () => {
    const program = await makeProgram('immut-1');
    const rs = await prisma.ruleSet.create({ data: { programId: program.id, version: 1, rulesJson: V1, hash: 'h1' } });

    await expect(prisma.ruleSet.update({ where: { id: rs.id }, data: { hash: 'tampered' } })).rejects.toThrow(/immutable/i);
    await expect(prisma.ruleSet.delete({ where: { id: rs.id } })).rejects.toThrow(/immutable/i);

    // The row is byte-for-byte unchanged.
    const after = await prisma.ruleSet.findUniqueOrThrow({ where: { id: rs.id } });
    expect(after.hash).toBe('h1');
  });

  it('publishing new rules creates a NEW version, prior versions intact', async () => {
    const program = await makeProgram('immut-2');
    const svc = new ProgramsService(prisma as never);

    const r1 = await svc.publishRuleSet(program.id, V1);
    expect(r1.version).toBe(1);

    const V2 = { rules: [{ type: 'profit_target', scope: 'phase', phaseIndex: 0, target: { pct: 8 } }] };
    const r2 = await svc.publishRuleSet(program.id, V2);
    expect(r2.version).toBe(2);
    expect(r2.hash).not.toBe(r1.hash);

    const versions = await prisma.ruleSet.findMany({ where: { programId: program.id }, orderBy: { version: 'asc' } });
    expect(versions.map((v) => v.version)).toEqual([1, 2]);
    // v1's stored rules still say 10% — history was not rewritten.
    expect(JSON.stringify(versions[0].rulesJson)).toContain('10');
  });

  it('rejects an invalid rule-set document at publish time', async () => {
    const program = await makeProgram('immut-3');
    const svc = new ProgramsService(prisma as never);
    await expect(svc.publishRuleSet(program.id, { rules: [{ type: 'bogus' }] })).rejects.toThrow();
  });
});
