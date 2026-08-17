/**
 * No-Docker dev launcher. Starts an embedded PostgreSQL (real Postgres binary, no Docker),
 * pushes the Prisma schema, applies the SQL triggers (rule-set immutability) that `db push`
 * does not manage, seeds on first run, switches Redis to the in-process shim, then boots the API.
 * Run with `npm run dev:local` (or the root `npm run dev`).
 *
 * Data persists in backend/.devdata/pg (gitignored). Delete that folder to reset.
 */
import EmbeddedPostgres from 'embedded-postgres';
import { execSync } from 'child_process';
import { existsSync, readdirSync, readFileSync } from 'fs';
import * as path from 'path';

const DATA_DIR = path.resolve(__dirname, '../.devdata/pg');
// 5434 (not 5433) so this runs alongside the Aurum Markets sibling's embedded Postgres.
const PORT = 5434;
const DB = 'aurumfunded';
const DATABASE_URL = `postgresql://postgres:postgres@localhost:${PORT}/${DB}?schema=public`;
const SQL_DIR = path.resolve(__dirname, '../prisma/sql');

// Dev safety net: log stray rejections instead of crashing the whole dev server.
process.on('unhandledRejection', (reason) => {
  console.error('[dev] unhandledRejection:', reason instanceof Error ? reason.message : reason);
});

async function main(): Promise<void> {
  const fresh = !existsSync(path.join(DATA_DIR, 'postgresql.conf'));
  const pg = new EmbeddedPostgres({
    databaseDir: DATA_DIR,
    user: 'postgres',
    password: 'postgres',
    port: PORT,
    persistent: true,
  });

  if (fresh) {
    console.log('› Initialising embedded PostgreSQL (first run)…');
    await pg.initialise();
  }
  console.log('› Starting embedded PostgreSQL on port', PORT);
  await pg.start();
  if (fresh) {
    // Create the DB as UTF-8 (Windows initdb defaults the cluster to WIN1252, which can't
    // store characters like ≈ or non-Latin names). template0 + C locale allows the override.
    const client = pg.getPgClient();
    await client.connect();
    try {
      await client.query(`CREATE DATABASE ${DB} WITH ENCODING 'UTF8' LC_COLLATE 'C' LC_CTYPE 'C' TEMPLATE template0`);
    } catch (e) {
      if (!/already exists/i.test((e as Error).message)) throw e;
    } finally {
      await client.end();
    }
  }

  // Env for Prisma + Nest: point at the embedded DB and use the in-process Redis shim.
  const env = { ...process.env, DATABASE_URL, REDIS_DRIVER: 'memory', PORT: process.env.PORT ?? '4000' };
  process.env.DATABASE_URL = DATABASE_URL;
  process.env.REDIS_DRIVER = 'memory';
  process.env.PORT = env.PORT;

  console.log('› Syncing schema (prisma db push)…');
  execSync('npx prisma db push --skip-generate --accept-data-loss', { stdio: 'inherit', env });

  // `prisma db push` does not manage raw SQL. Apply every trigger in prisma/sql/ idempotently on each
  // boot so the honest-by-design guarantees (immutable rule-sets + breach evidence) hold in dev too.
  if (existsSync(SQL_DIR)) {
    const files = readdirSync(SQL_DIR).filter((f) => f.endsWith('.sql')).sort();
    console.log(`› Applying ${files.length} SQL trigger(s)…`);
    const target = new (await import('pg')).Client({ connectionString: DATABASE_URL });
    await target.connect();
    try {
      for (const f of files) await target.query(readFileSync(path.join(SQL_DIR, f), 'utf8'));
    } finally {
      await target.end();
    }
  }

  if (fresh) {
    console.log('› Seeding demo data…');
    execSync('npx ts-node --transpile-only prisma/seed.ts', { stdio: 'inherit', env });
  }

  const shutdown = async (): Promise<void> => {
    console.log('\n› Stopping embedded PostgreSQL…');
    try {
      await pg.stop();
    } finally {
      process.exit(0);
    }
  };
  process.on('SIGINT', () => void shutdown());
  process.on('SIGTERM', () => void shutdown());

  console.log('› Booting Aurum Funded API…\n');
  await import('../src/main');
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
