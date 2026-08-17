/**
 * Aurum Funded — one-command seed (idempotent). Creates instruments (FX + futures), the real-money
 * chart of accounts, an ADMIN (TOTP enabled) + a demo CLIENT, the representative programs each with a
 * published v1 rule-set, one demo eval account mid-challenge, and labelled demo leaderboard rows.
 *
 * All demo/marketing figures are flagged (isDemo) and labelled in-UI — never fabricated stats.
 */
import { AssetClass, LedgerAccountKind, PrismaClient } from '@prisma/client';
import * as argon2 from 'argon2';
import { authenticator } from 'otplib';
import { ruleSetHash } from '../src/modules/rules-engine/canonical';
import { parseRuleSet, RuleSetDoc } from '../src/modules/rules-engine/rule-set.schema';

const prisma = new PrismaClient();

// ─────────────────────────── instruments ───────────────────────────

interface FxSpec {
  symbol: string;
  displayName: string;
  category: 'FX_MAJOR' | 'FX_MINOR' | 'METAL';
  digits: number;
  contractSize: number;
  base: string;
  quote: string;
}

const FX: FxSpec[] = [
  { symbol: 'EURUSD', displayName: 'Euro / US Dollar', category: 'FX_MAJOR', digits: 5, contractSize: 100000, base: 'EUR', quote: 'USD' },
  { symbol: 'GBPUSD', displayName: 'British Pound / US Dollar', category: 'FX_MAJOR', digits: 5, contractSize: 100000, base: 'GBP', quote: 'USD' },
  { symbol: 'USDJPY', displayName: 'US Dollar / Japanese Yen', category: 'FX_MAJOR', digits: 3, contractSize: 100000, base: 'USD', quote: 'JPY' },
  { symbol: 'AUDUSD', displayName: 'Australian Dollar / US Dollar', category: 'FX_MAJOR', digits: 5, contractSize: 100000, base: 'AUD', quote: 'USD' },
  { symbol: 'USDCAD', displayName: 'US Dollar / Canadian Dollar', category: 'FX_MAJOR', digits: 5, contractSize: 100000, base: 'USD', quote: 'CAD' },
  { symbol: 'USDCHF', displayName: 'US Dollar / Swiss Franc', category: 'FX_MAJOR', digits: 5, contractSize: 100000, base: 'USD', quote: 'CHF' },
  { symbol: 'XAUUSD', displayName: 'Gold / US Dollar', category: 'METAL', digits: 2, contractSize: 100, base: 'XAU', quote: 'USD' },
  { symbol: 'XAGUSD', displayName: 'Silver / US Dollar', category: 'METAL', digits: 3, contractSize: 5000, base: 'XAG', quote: 'USD' },
];

interface FutSpec {
  symbol: string;
  displayName: string;
  digits: number;
  tickSize: number;
  tickValue: number;
  multiplier: number;
  perContractMargin: number;
  microOf?: string;
}

// tickValue === tickSize × multiplier (verified). perContractMargin = firm-set intraday $ (demo).
const FUT: FutSpec[] = [
  { symbol: 'ES', displayName: 'E-mini S&P 500', digits: 2, tickSize: 0.25, tickValue: 12.5, multiplier: 50, perContractMargin: 500 },
  { symbol: 'NQ', displayName: 'E-mini Nasdaq-100', digits: 2, tickSize: 0.25, tickValue: 5, multiplier: 20, perContractMargin: 500 },
  { symbol: 'YM', displayName: 'E-mini Dow', digits: 0, tickSize: 1, tickValue: 5, multiplier: 5, perContractMargin: 500 },
  { symbol: 'RTY', displayName: 'E-mini Russell 2000', digits: 1, tickSize: 0.1, tickValue: 5, multiplier: 50, perContractMargin: 500 },
  { symbol: 'CL', displayName: 'Crude Oil', digits: 2, tickSize: 0.01, tickValue: 10, multiplier: 1000, perContractMargin: 1000 },
  { symbol: 'GC', displayName: 'Gold Futures', digits: 1, tickSize: 0.1, tickValue: 10, multiplier: 100, perContractMargin: 1000 },
  { symbol: 'MES', displayName: 'Micro E-mini S&P 500', digits: 2, tickSize: 0.25, tickValue: 1.25, multiplier: 5, perContractMargin: 50, microOf: 'ES' },
  { symbol: 'MNQ', displayName: 'Micro E-mini Nasdaq-100', digits: 2, tickSize: 0.25, tickValue: 0.5, multiplier: 2, perContractMargin: 50, microOf: 'NQ' },
  { symbol: 'MYM', displayName: 'Micro E-mini Dow', digits: 0, tickSize: 1, tickValue: 0.5, multiplier: 0.5, perContractMargin: 50, microOf: 'YM' },
  { symbol: 'M2K', displayName: 'Micro E-mini Russell 2000', digits: 1, tickSize: 0.1, tickValue: 0.5, multiplier: 5, perContractMargin: 50, microOf: 'RTY' },
  { symbol: 'MGC', displayName: 'Micro Gold', digits: 1, tickSize: 0.1, tickValue: 1, multiplier: 10, perContractMargin: 100, microOf: 'GC' },
];

async function seedInstruments(): Promise<void> {
  for (const i of FX) {
    const pip = i.digits >= 4 ? 0.0001 : i.digits === 3 ? 0.01 : i.digits === 2 ? 0.01 : 0.01;
    const point = i.digits === 5 || i.digits === 3 ? pip / 10 : pip;
    await prisma.instrument.upsert({
      where: { symbol: i.symbol },
      update: {},
      create: {
        symbol: i.symbol,
        displayName: i.displayName,
        category: i.category,
        digits: i.digits,
        contractSize: i.contractSize,
        pipSize: pip,
        pointSize: point,
        leverageCap: 100,
        marginCurrency: 'USD',
        quoteCurrency: i.quote,
        baseCurrency: i.base,
        minLot: 0.01,
        maxLot: 50,
        lotStep: 0.01,
      },
    });
  }
  for (const f of FUT) {
    await prisma.instrument.upsert({
      where: { symbol: f.symbol },
      update: {},
      create: {
        symbol: f.symbol,
        displayName: f.displayName,
        category: 'FUTURES',
        digits: f.digits,
        contractSize: f.multiplier, // notional multiplier
        pipSize: f.tickSize,
        pointSize: f.tickSize,
        leverageCap: 1,
        marginCurrency: 'USD',
        quoteCurrency: 'USD',
        baseCurrency: 'USD',
        minLot: 1,
        maxLot: 50,
        lotStep: 1,
        tickSize: f.tickSize,
        tickValue: f.tickValue,
        contractMultiplier: f.multiplier,
        perContractMargin: f.perContractMargin,
        microOfSymbol: f.microOf ?? null,
        sessionTz: 'America/New_York',
      },
    });
  }
  console.log(`  · instruments: ${FX.length} FX/metal + ${FUT.length} futures`);
}

// ─────────────────────────── chart of accounts (real money only) ───────────

const LEDGER_ACCOUNTS: { code: string; kind: LedgerAccountKind }[] = [
  { code: 'company:cash', kind: 'ASSET' },
  { code: 'psp:mpesa:clearing', kind: 'ASSET' },
  { code: 'psp:card:clearing', kind: 'ASSET' },
  { code: 'psp:crypto:clearing', kind: 'ASSET' },
  { code: 'revenue:challenge_fees', kind: 'REVENUE' },
  { code: 'revenue:resets', kind: 'REVENUE' },
  { code: 'revenue:activation_fees', kind: 'REVENUE' },
  { code: 'expense:trader_payouts', kind: 'EXPENSE' },
  { code: 'expense:affiliate_commissions', kind: 'EXPENSE' },
  { code: 'liability:trader_payout_payable', kind: 'LIABILITY' },
  { code: 'liability:affiliate_payable', kind: 'LIABILITY' },
  { code: 'liability:refunds_pending', kind: 'LIABILITY' },
];

async function seedLedger(): Promise<void> {
  for (const a of LEDGER_ACCOUNTS) {
    await prisma.ledgerAccount.upsert({ where: { code: a.code }, update: {}, create: { code: a.code, kind: a.kind } });
  }
  console.log(`  · ledger: ${LEDGER_ACCOUNTS.length} system accounts (real money only)`);
}

// ─────────────────────────── users ───────────────────────────

async function seedUsers(): Promise<{ demoUserId: string }> {
  const adminSecret = authenticator.generateSecret();
  const admin = await prisma.user.upsert({
    where: { email: 'admin@aurumfunded.com' },
    update: {},
    create: {
      email: 'admin@aurumfunded.com',
      passwordHash: await argon2.hash('Aurum#Admin1', { type: argon2.argon2id }),
      role: 'ADMIN',
      firstName: 'Aurum',
      lastName: 'Admin',
      totpSecret: adminSecret,
      totpEnabledAt: new Date(),
    },
  });
  if (admin.totpSecret) {
    const uri = authenticator.keyuri('admin@aurumfunded.com', 'Aurum Funded', admin.totpSecret);
    console.log(`  · admin: admin@aurumfunded.com / Aurum#Admin1  (TOTP: ${uri})`);
  }

  const demo = await prisma.user.upsert({
    where: { email: 'demo@aurumfunded.com' },
    update: {},
    create: {
      email: 'demo@aurumfunded.com',
      passwordHash: await argon2.hash('Aurum#Demo1', { type: argon2.argon2id }),
      role: 'CLIENT',
      firstName: 'Demo',
      lastName: 'Trader',
      phone: '+254700000000',
      country: 'KE',
    },
  });
  console.log('  · demo client: demo@aurumfunded.com / Aurum#Demo1');
  return { demoUserId: demo.id };
}

// ─────────────────────────── programs + rule-sets ───────────────────────────

interface ProgramSeed {
  slug: string;
  name: string;
  assetClass: AssetClass;
  accountSize: number;
  model: 'ONE_STEP' | 'TWO_STEP' | 'THREE_STEP' | 'INSTANT';
  priceMinor: number;
  profitSplitPct: number;
  dayBoundaryTz: string;
  sortOrder: number;
  phases: { index: number; kind: 'EVALUATION' | 'FUNDED'; label: string }[];
  rules: RuleSetDoc;
}

const PROGRAMS: ProgramSeed[] = [
  {
    slug: 'fx-2step-100k',
    name: 'FX Challenge — 2 Step, $100k',
    assetClass: 'FX',
    accountSize: 100000,
    model: 'TWO_STEP',
    priceMinor: 54000,
    profitSplitPct: 80,
    dayBoundaryTz: 'Europe/Berlin',
    sortOrder: 1,
    phases: [
      { index: 0, kind: 'EVALUATION', label: 'Phase 1' },
      { index: 1, kind: 'EVALUATION', label: 'Phase 2' },
      { index: 2, kind: 'FUNDED', label: 'Funded' },
    ],
    rules: {
      rules: [
        { type: 'profit_target', scope: 'phase', phaseIndex: 0, target: { pct: 10 } },
        { type: 'profit_target', scope: 'phase', phaseIndex: 1, target: { pct: 5 } },
        { type: 'max_daily_loss', scope: 'phase', limit: { pct: 5 }, anchor: 'day_start_balance', basis: 'initial' },
        { type: 'static_max_drawdown', scope: 'phase', drawdown: { pct: 10 } },
        { type: 'min_trading_days', scope: 'phase', days: 4, requireProfitable: false },
        { type: 'weekend_holding', scope: 'phase', allowed: true },
        { type: 'news_blackout', scope: 'phase', minutesBefore: 2, minutesAfter: 2, action: 'flag' },
        { type: 'inactivity', scope: 'phase', days: 30 },
        { type: 'max_daily_loss', scope: 'funded', limit: { pct: 5 }, anchor: 'day_start_balance', basis: 'initial' },
        { type: 'static_max_drawdown', scope: 'funded', drawdown: { pct: 10 } },
      ],
    },
  },
  {
    slug: 'fx-1step-50k',
    name: 'FX Challenge — 1 Step, $50k',
    assetClass: 'FX',
    accountSize: 50000,
    model: 'ONE_STEP',
    priceMinor: 34500,
    profitSplitPct: 90,
    dayBoundaryTz: 'Europe/Berlin',
    sortOrder: 2,
    phases: [
      { index: 0, kind: 'EVALUATION', label: 'Evaluation' },
      { index: 1, kind: 'FUNDED', label: 'Funded' },
    ],
    rules: {
      rules: [
        { type: 'profit_target', scope: 'phase', phaseIndex: 0, target: { pct: 10 } },
        { type: 'max_daily_loss', scope: 'phase', limit: { pct: 3 }, anchor: 'day_start_balance', basis: 'initial' },
        { type: 'trailing_max_drawdown', scope: 'phase', trail: { pct: 10 }, basis: 'eod', lockAtInitial: false, lockBuffer: 0 },
        { type: 'min_trading_days', scope: 'phase', days: 4, requireProfitable: false },
        { type: 'weekend_holding', scope: 'phase', allowed: true },
        { type: 'news_blackout', scope: 'phase', minutesBefore: 2, minutesAfter: 2, action: 'flag' },
        { type: 'inactivity', scope: 'phase', days: 30 },
        { type: 'max_daily_loss', scope: 'funded', limit: { pct: 3 }, anchor: 'day_start_balance', basis: 'initial' },
        { type: 'trailing_max_drawdown', scope: 'funded', trail: { pct: 10 }, basis: 'eod', lockAtInitial: false, lockBuffer: 0 },
      ],
    },
  },
  {
    slug: 'fut-eval-50k',
    name: 'Futures Evaluation — $50k',
    assetClass: 'FUTURES',
    accountSize: 50000,
    model: 'ONE_STEP',
    priceMinor: 4900,
    profitSplitPct: 90,
    dayBoundaryTz: 'America/New_York',
    sortOrder: 3,
    phases: [
      { index: 0, kind: 'EVALUATION', label: 'Combine' },
      { index: 1, kind: 'FUNDED', label: 'Funded' },
    ],
    rules: {
      rules: [
        { type: 'profit_target', scope: 'phase', phaseIndex: 0, target: { amount: 3000 } },
        { type: 'max_daily_loss', scope: 'phase', limit: { amount: 1000 }, anchor: 'session_start_balance', basis: 'anchor' },
        { type: 'trailing_max_drawdown', scope: 'phase', trail: { amount: 2000 }, basis: 'eod', lockAtInitial: true, lockBuffer: 0 },
        { type: 'min_trading_days', scope: 'phase', days: 2, requireProfitable: false },
        { type: 'position_limit', scope: 'phase', maxContracts: 5 },
        { type: 'flat_by_close', scope: 'phase', time: '16:10', tz: 'America/New_York' },
        { type: 'inactivity', scope: 'phase', days: 30 },
        { type: 'max_daily_loss', scope: 'funded', limit: { amount: 1000 }, anchor: 'session_start_balance', basis: 'anchor' },
        { type: 'trailing_max_drawdown', scope: 'funded', trail: { amount: 2000 }, basis: 'eod', lockAtInitial: true, lockBuffer: 0 },
        { type: 'consistency', scope: 'funded', maxBestDayPct: 40 },
      ],
    },
  },
  {
    slug: 'fut-eval-150k',
    name: 'Futures Evaluation — $150k (intraday trailing)',
    assetClass: 'FUTURES',
    accountSize: 150000,
    model: 'ONE_STEP',
    priceMinor: 19900,
    profitSplitPct: 90,
    dayBoundaryTz: 'America/New_York',
    sortOrder: 4,
    phases: [
      { index: 0, kind: 'EVALUATION', label: 'Combine' },
      { index: 1, kind: 'FUNDED', label: 'Funded' },
    ],
    rules: {
      rules: [
        { type: 'profit_target', scope: 'phase', phaseIndex: 0, target: { amount: 9000 } },
        { type: 'max_daily_loss', scope: 'phase', limit: { amount: 3000 }, anchor: 'session_start_balance', basis: 'anchor' },
        { type: 'trailing_max_drawdown', scope: 'phase', trail: { amount: 4500 }, basis: 'intraday', lockAtInitial: true, lockBuffer: 100 },
        { type: 'min_trading_days', scope: 'phase', days: 1, requireProfitable: false },
        { type: 'position_limit', scope: 'phase', maxContracts: 15 },
        { type: 'flat_by_close', scope: 'phase', time: '16:10', tz: 'America/New_York' },
        { type: 'inactivity', scope: 'phase', days: 30 },
        { type: 'trailing_max_drawdown', scope: 'funded', trail: { amount: 4500 }, basis: 'intraday', lockAtInitial: true, lockBuffer: 100 },
        { type: 'consistency', scope: 'funded', maxBestDayPct: 40 },
      ],
    },
  },
];

async function seedPrograms(): Promise<string> {
  let firstProgramId = '';
  for (const p of PROGRAMS) {
    const doc = parseRuleSet(p.rules); // fail loudly on a bad seed
    const program = await prisma.program.upsert({
      where: { slug: p.slug },
      update: {},
      create: {
        slug: p.slug,
        name: p.name,
        assetClass: p.assetClass,
        accountSize: p.accountSize,
        model: p.model,
        priceMinor: p.priceMinor,
        profitSplitPct: p.profitSplitPct,
        dayBoundaryTz: p.dayBoundaryTz,
        sortOrder: p.sortOrder,
        phases: { create: p.phases },
      },
    });
    if (!firstProgramId) firstProgramId = program.id;
    // Publish v1 rule-set if none exists yet (append-only; never mutates).
    const existing = await prisma.ruleSet.findFirst({ where: { programId: program.id } });
    if (!existing) {
      await prisma.ruleSet.create({
        data: { programId: program.id, version: 1, rulesJson: doc as object, hash: ruleSetHash(doc) },
      });
    }
  }
  console.log(`  · programs: ${PROGRAMS.length}, each with a published v1 rule-set`);
  return firstProgramId;
}

// ─────────────────────────── demo scenarios (populate the dashboard) ────────
// Three hand-crafted eval accounts for the demo client so the dashboard shows the full story:
// a live mid-challenge account, a breached account with its immutable evidence, and a funded account
// eligible for a payout. Sim balances are game state (= initial + Σ closed-trade P&L). Labelled demo.

const DAY = 86_400_000;

async function makeSim(userId: string, size: number, balance: number, status: 'ACTIVE' | 'READONLY' = 'ACTIVE') {
  return prisma.tradingAccount.create({ data: { userId, currency: 'USD', startingBalance: size, balance, status } });
}

/** Create closed CLOSE trades whose P&L sums to `net`, spread across `dayPnls.length` trading days. */
async function makeTrades(simId: string, instrumentId: string, dayPnls: number[]): Promise<void> {
  const now = Date.now();
  for (let d = 0; d < dayPnls.length; d++) {
    const ts = new Date(now - (dayPnls.length - d) * DAY + 6 * 3_600_000); // mid-day each day
    await prisma.trade.create({
      data: { accountId: simId, instrumentId, kind: 'CLOSE', side: d % 2 ? 'SELL' : 'BUY', lots: '1', price: '0', pnl: String(dayPnls[d]), executedAt: ts },
    });
  }
}

async function makeSnapshots(evalAccountId: string, simId: string, size: number, dailyEquity: number[]): Promise<void> {
  const now = Date.now();
  let wm = size;
  for (let d = 0; d < dailyEquity.length; d++) {
    const eq = dailyEquity[d];
    wm = Math.max(wm, eq);
    const boundary = new Date(new Date(now - (dailyEquity.length - d) * DAY).toISOString().slice(0, 10) + 'T00:00:00.000Z');
    await prisma.dailySnapshot.create({
      data: { evalAccountId, simAccountId: simId, boundaryDate: boundary, balance: String(eq), equity: String(eq), watermark: String(wm), tradedToday: true },
    });
  }
}

async function seedDemoScenarios(demoUserId: string): Promise<void> {
  if ((await prisma.evalAccount.count({ where: { userId: demoUserId } })) > 0) return;
  const bySlug = async (slug: string) => prisma.program.findUniqueOrThrow({ where: { slug } });
  const eurusd = await prisma.instrument.findUniqueOrThrow({ where: { symbol: 'EURUSD' } });
  const es = await prisma.instrument.findUniqueOrThrow({ where: { symbol: 'ES' } });

  // 1) Mid-challenge ACTIVE — 2-step FX $100k, +$4,200 over 3 days (min-days 3 of 4).
  {
    const p = await bySlug('fx-2step-100k');
    const size = Number(p.accountSize);
    const balance = size + 4200;
    const sim = await makeSim(demoUserId, size, balance);
    const ea = await prisma.evalAccount.create({
      data: {
        userId: demoUserId, programId: p.id, ruleSetVersion: 1, phaseIndex: 0, status: 'ACTIVE', platform: 'INTERNAL',
        simAccountId: sim.id, platformLogin: String(sim.login), platformServer: 'AURUM-SIM',
        watermark: balance, dayAnchorBalance: balance, dayAnchorEquity: balance,
        events: { create: [{ toStatus: 'PURCHASED', reason: 'seed' }, { fromStatus: 'PURCHASED', toStatus: 'ACTIVE', reason: 'provisioned' }] },
      },
    });
    await makeTrades(sim.id, eurusd.id, [1500, 900, 1800]);
    await makeSnapshots(ea.id, sim.id, size, [size + 1500, size + 2400, size + 4200]);
  }

  // 2) BREACHED — futures $50k, daily-loss breach with immutable evidence.
  {
    const p = await bySlug('fut-eval-50k');
    const size = Number(p.accountSize);
    const balance = size - 1500;
    const sim = await makeSim(demoUserId, size, balance, 'READONLY');
    const ea = await prisma.evalAccount.create({
      data: {
        userId: demoUserId, programId: p.id, ruleSetVersion: 1, phaseIndex: 0, status: 'BREACHED', platform: 'INTERNAL',
        simAccountId: sim.id, platformLogin: String(sim.login), platformServer: 'AURUM-SIM',
        watermark: size + 200, dayAnchorBalance: size - 300, dayAnchorEquity: size - 300,
        events: { create: [
          { toStatus: 'PURCHASED', reason: 'seed' },
          { fromStatus: 'PURCHASED', toStatus: 'ACTIVE', reason: 'provisioned' },
          { fromStatus: 'ACTIVE', toStatus: 'BREACHED', reason: 'max_daily_loss breached — equity 48700 below limit (threshold 1000).' },
        ] },
      },
    });
    await makeTrades(sim.id, es.id, [-300, -1200]);
    await prisma.breachRecord.create({
      data: {
        evalAccountId: ea.id, ruleType: 'max_daily_loss', threshold: 1000, observedValue: 1200, equitySnapshot: 48700,
        openPositions: [],
        evidence: { kind: 'daily_loss', floor: 48900, balance: 48700, equity: 48700, ruleSetVersion: 1, note: 'Equity 48700 breached the daily-loss limit (anchor 49900, floor 48900).' },
      },
    });
  }

  // 3) FUNDED_ACTIVE — 1-step FX $50k funded, +$3,800 net → payout-eligible (90% → $3,420).
  {
    const p = await bySlug('fx-1step-50k');
    const size = Number(p.accountSize);
    const balance = size + 3800;
    const sim = await makeSim(demoUserId, size, balance);
    const ea = await prisma.evalAccount.create({
      data: {
        userId: demoUserId, programId: p.id, ruleSetVersion: 1, phaseIndex: 1, status: 'FUNDED_ACTIVE', platform: 'INTERNAL',
        simAccountId: sim.id, platformLogin: String(sim.login), platformServer: 'AURUM-SIM',
        watermark: balance, dayAnchorBalance: balance, dayAnchorEquity: balance,
        events: { create: [
          { toStatus: 'PURCHASED', reason: 'seed' },
          { fromStatus: 'PURCHASED', toStatus: 'ACTIVE', reason: 'provisioned' },
          { fromStatus: 'ACTIVE', toStatus: 'PHASE_PASSED', reason: 'evaluation passed' },
          { fromStatus: 'PHASE_PASSED', toStatus: 'FUNDED_PROVISIONING', reason: 'funding' },
          { fromStatus: 'FUNDED_PROVISIONING', toStatus: 'FUNDED_ACTIVE', reason: 'funded account ready' },
        ] },
      },
    });
    await makeTrades(sim.id, eurusd.id, [1200, 900, 1700]);
    await makeSnapshots(ea.id, sim.id, size, [size + 1200, size + 2100, size + 3800]);
    await prisma.certificate.create({ data: { userId: demoUserId, evalAccountId: ea.id, type: 'FUNDED', detailsJson: { program: p.slug, size } } });
  }

  console.log('  · demo scenarios: 3 eval accounts (ACTIVE mid-challenge, BREACHED w/ evidence, FUNDED payout-eligible)');
}

async function seedLeaderboard(): Promise<void> {
  const count = await prisma.leaderboardEntry.count();
  if (count > 0) return;
  const rows = [
    { displayName: 'A. Mwangi', country: 'KE', profit: 18420 },
    { displayName: 'S. Otieno', country: 'KE', profit: 15230 },
    { displayName: 'J. Kamau', country: 'KE', profit: 12110 },
    { displayName: 'L. Wanjiru', country: 'KE', profit: 9870 },
  ];
  await prisma.leaderboardEntry.createMany({
    data: rows.map((r, i) => ({
      userId: 'demo',
      displayName: r.displayName,
      country: r.country,
      metricJson: { profitUsd: r.profit },
      isDemo: true, // labelled "demo data" in-UI — never presented as a real stat
      period: 'all-time',
      rank: i + 1,
    })),
  });
  console.log('  · leaderboard: 4 DEMO rows (flagged isDemo, labelled in-UI)');
}

async function seedCommerce(demoUserId: string): Promise<void> {
  await prisma.coupon.upsert({
    where: { code: 'WELCOME20' },
    update: {},
    create: { code: 'WELCOME20', kind: 'PERCENT', value: 20, active: true },
  });
  await prisma.affiliate.upsert({
    where: { userId: demoUserId },
    update: {},
    create: { userId: demoUserId, code: 'DEMO10', commissionPct: 10, approved: true },
  });
  console.log('  · commerce: coupon WELCOME20 (20% off) + affiliate DEMO10 (10%)');
}

async function seedStaffAndQueues(demoUserId: string): Promise<void> {
  // Staff for the maker-checker demo (two DISTINCT approvers). Password login for demo ease; TOTP
  // enforcement for staff is a P7 hardening item.
  const staff: [string, string, 'PAYMENTS' | 'COMPLIANCE' | 'RISK'][] = [
    ['payments@aurumfunded.com', 'Aurum#Pay1', 'PAYMENTS'],
    ['compliance@aurumfunded.com', 'Aurum#Comp1', 'COMPLIANCE'],
    ['risk@aurumfunded.com', 'Aurum#Risk1', 'RISK'],
  ];
  for (const [email, pw, role] of staff) {
    await prisma.user.upsert({
      where: { email },
      update: {},
      create: { email, passwordHash: await argon2.hash(pw, { type: argon2.argon2id }), role, firstName: role[0] + role.slice(1).toLowerCase() },
    });
  }
  console.log('  · staff: payments@ / compliance@ / risk@ (Aurum#Pay1 / Aurum#Comp1 / Aurum#Risk1)');

  // A pending KYC for the demo trader → shows in the admin KYC queue + gates their first payout.
  await prisma.kycProfile.upsert({
    where: { userId: demoUserId },
    update: {},
    create: { userId: demoUserId, status: 'PENDING', legalName: 'Demo Trader' },
  });
  const existingDoc = await prisma.kycDocument.count({ where: { userId: demoUserId } });
  if (existingDoc === 0) {
    for (const type of ['ID_FRONT', 'SELFIE', 'PROOF_OF_ADDRESS'] as const) {
      await prisma.kycDocument.create({ data: { userId: demoUserId, type, storageKey: `kyc/${demoUserId}/${type.toLowerCase()}`, status: 'PENDING' } });
    }
  }

  // A couple of demo fraud signals so the fraud desk has content.
  if ((await prisma.fraudSignal.count()) === 0) {
    await prisma.fraudSignal.createMany({
      data: [
        { kind: 'multi_account_ip', score: 60, status: 'OPEN', evidence: { key: 'demo:ip', ip: '102.68.10.5', users: 3, note: 'Three accounts share a login IP (demo data).' } },
        { kind: 'purchase_velocity', score: 40, status: 'OPEN', evidence: { key: 'demo:pv', userEmail: 'demo@aurumfunded.com', count: 4, note: 'Four purchases within an hour (demo data).' } },
      ],
    });
  }
  console.log('  · admin queues: pending KYC + 2 DEMO fraud signals');
}

async function main(): Promise<void> {
  console.log('Seeding Aurum Funded…');
  await seedInstruments();
  await seedLedger();
  const { demoUserId } = await seedUsers();
  await seedPrograms();
  await seedDemoScenarios(demoUserId);
  await seedCommerce(demoUserId);
  await seedStaffAndQueues(demoUserId);
  await seedLeaderboard();
  console.log('✓ Seed complete.');
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => void prisma.$disconnect());
