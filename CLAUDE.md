# CLAUDE.md — Aurum Funded (working brand) — Living Project Memory

> Read this first in any new session. Single source of truth for stack decisions, conventions,
> implemented formulas, gotchas, and the per-phase changelog. The full build brief lives in the
> conversation history (PROPFIRM_MASTER_PROMPT); this file is the resumable distillation of decisions
> actually made. Sibling project: **Aurum Markets** broker at `../Broaker` — we reuse its `market-data`,
> `trading`, `ledger`, `payments` modules and mirror its working agreements verbatim.

## What this is
A production-grade **proprietary-trading-firm platform** (marketing + checkout, trader dashboard,
trading terminal, admin/risk backoffice) for **FX + futures** evaluations. Traders buy a simulated
evaluation, trade under published pinned rules, and on passing get a funded (still simulated) account
with a real profit split from company funds. Kenya-core market (M-Pesa), global-capable (USDT). Built
**demo-first**: simulated feeds + sandbox payments by default; real PSP/payout rails behind explicit env
flags, never on by default.

## Non-negotiable principles (override everything on conflict)
1. **Money math is sacred.** Prisma `Decimal`/integer minor units end to end. **Only REAL cash events
   touch the double-entry ledger** (fees, refunds, payouts, affiliate commissions). **Simulated account
   balances are NOT ledger entries — sim equity is game state.** A payout becomes a real ledger
   *liability* only when **approved**.
2. **Honest-by-design rules engine.** Rules are data, published in full, **versioned and pinned to the
   account at purchase — never changed retroactively.** Every breach writes an immutable evidence record
   (rule, threshold, observed value, equity snapshot, open positions, timestamp) the trader sees in full.
   The platform is *architecturally incapable* of opaque/retroactive enforcement.
3. **UI = FTMO/Topstep register, not Discord-hype.** Design system precedes components. Banned-patterns
   list enforced, incl. prop-specific dark patterns (fake payout screenshots, fabricated totals,
   countdown/scarcity timers, "X viewing"). Demo data labelled in-UI.
4. **Demo-first, real money behind flags.** Simulated feeds, sandbox payments, seeded labelled demo data.
   Live PSP/payout keys behind explicit env flags. Challenge fees are real e-commerce → truthful copy +
   legal pages (counsel-marked) are part of the build.
5. **Phase discipline; ask, don't guess; keep this file current.** Plan mode per phase; never mark a
   phase done with failing tests. Stop before anything that moves real client money or enables live
   PSP/payout credentials.

## Locked stack (do not substitute without asking) — identical to Aurum Markets
- **Frontend:** Next.js App Router + TS strict. Tailwind consuming CSS-variable tokens only (no raw hex
  in components). Zustand (realtime) + TanStack Query (server state). Charts: `lightweight-charts`,
  imperative (never React state per tick). Forms: react-hook-form + zod (schemas shared with backend).
- **Backend:** NestJS on Fastify. Prisma + PostgreSQL 16. Redis. BullMQ jobs. `ws` gateway. zod at every
  boundary.
- **Infra (dev):** docker-compose (postgres:16, redis:7), documented `.env.example`, one-command seed.
  (Note the Broaker gotcha: this sandbox may need a no-Docker embedded-Postgres dev path — carry it over.)
- **Testing:** Vitest unit + property tests (rules engine, ledger, money); Playwright smoke.

## Conventions
- Monorepo, npm/pnpm workspaces. **Two app folders: `frontend/` and `backend/`** (lowercase per brief §4;
  note Broaker used capitalised `Frontend/Backend` — this repo follows the brief's lowercase layout).
- REST under `/api/v1`, consistent error envelope. WS: public quote channel + private account/objectives
  channel. Conventional commits. Docs kept current: ARCHITECTURE.md, DESIGN_NOTES.md, OPERATIONS_NOTES.md,
  BRAND.md, and the generated RULEBOOK.md.

## Reuse map (from ../Broaker — verified present)
- `Backend/src/modules/market-data/feed/` — `FeedAdapter` + `SimulatedFeed` (mean-reverting walk,
  weekend closures). **Extend** with a futures mode (Globex sessions, settlement marks, session gaps).
- `Backend/src/modules/trading/engine.ts` — pure Decimal engine (margin, floatingPnl, pipValue, swap,
  accountMetrics, stopOutPlan, settlementLines). **Extend** for futures: per-contract $ margin (not
  notional/leverage) and P&L = `Δprice/tick_size × tick_value × contracts`.
- `Backend/src/modules/ledger/` + `payments/` — double-entry ledger + `MpesaDarajaProvider` (OAuth+STK+
  B2C, idempotent callbacks). Reuse for challenge fees / refunds / payouts / commissions.
- `Backend/src/common/money/decimal.ts` — `money()/price()` helper, decimal.js precision 40, banker's
  rounding. Reuse verbatim.
- `Frontend/src/styles/tokens.css` + UI primitives — reuse the *family*, re-derive tokens per DESIGN_NOTES.

## Design direction decided (Phase 0 — see docs/DESIGN_NOTES.md §8)
- **Name:** Aurum Funded (sibling to Aurum Markets). Positioning: transparent-by-design funded-trader
  program; simulated trading, real payouts; Kenya-native funding (M-Pesa) + USDT global.
- **Look:** dark-first, near-black 4-step surfaces (a touch cooler/deeper than the broker:
  #08090D/#0F1116/#161922/#232733), **amber-gold signet** (#E6B450, Aurum family) used sparingly.
- **Semantic discipline:** green (#2EBD85)/red (#F0616E) reserved for P&L only; **buy=blue (#2F74E0),
  sell=red (#E24C57)** in the terminal. NEW **threshold palette**: target=gold, daily-loss=amber
  (#E8A13C), max-DD floor=red.
- **Type:** Fraunces (marketing display) + Inter (UI) + Roboto Mono (focal numerals, tabular-nums).
- **Signature element:** the **Objectives Instrument** — one instrument-grade chart layering equity
  curve + profit-target line + trailing-DD floor (ratchets & locks visibly) + today's daily-loss line
  with reset countdown. Built on the reused lightweight-charts pipeline (real data). Compact gauge
  variant on cards + terminal account bar (amber near daily loss, red near DD floor, flat-by-close
  countdown for futures).
- Self-critiqued vs the generic "shadcn + violet + recharts" default; banned-patterns checked.

## Rules-engine facts locked from research (see OPERATIONS_NOTES.md Part 2 — the spec)
- **Daily-loss anchor** ∈ {day-start balance (FTMO/FundedNext), max(balance,equity) (The5ers/FundingPips),
  session-start balance (futures)}; breach test always on live equity. Day boundary = **per-program
  timezone** (17:00 America/New_York futures; midnight CE(S)T FX) — handle DST, test boundary-second fill.
- **Static DD:** breach `equity < initial×(1−dd%)`. **Trailing DD:** `peak=max(peak, ref)` where ref =
  intraday equity (intraday) or EOD balance (EOD); `floor=peak−trail`; **lock-at-initial** freezes floor
  once `floor ≥ lock_target` — **Topstep locks at starting balance; Apex/MFFU at starting+$100**.
- **Profit target:** closed balance ≥ initial×(1+target) AND min-days met AND no consistency violation.
  Floating profit never passes.
- **Consistency:** best_day/total ≤ c% at pass/payout; show exact remainder to trader.
- **Min trading day** = calendar day (program tz) with ≥1 fill; some firms use "profitable day" ≥ threshold.
- **Futures P&L** = `Δprice/tick_size × tick_value × contracts`; **per-contract $ intraday margin** (not
  leverage); micros count 1/10; Globex sessions Sun 18:00→Fri 17:00 ET with 17:00–18:00 maintenance break.
- **DON'T ingest legacy tables:** Apex 4.0 (2026-03-01), MFFU (Jul 2025), Topstep (2026) restructured.

## Cashflow / ledger facts locked (OPERATIONS_NOTES.md Part 4)
- Only real cash touches the ledger. Chart of accounts: `psp:{mpesa,card,crypto}:clearing`,
  `company:cash`, `revenue:{challenge_fees,resets,activation_fees}`, `expense:{trader_payouts,
  affiliate_commissions}`, `liability:{trader_payout_payable,affiliate_payable,refunds_pending}`.
  Σdebits=Σcredits transactionally + nightly job.
- KYC gate at **first payout**, not signup. Payout: eligibility from sim state (`payable=net×split`) →
  request → KYC → maker-checker (payments initiates, compliance releases, journal previewed) → on approve
  `payable` becomes real liability → rail → **sim balance resets to initial**.
- Webhook idempotency (same M-Pesa callback ×5 → one entry, one provisioning) — reuse Broaker pattern.
- Kenya loop: **M-Pesa STK deposits + B2C payouts**, USDT global rail, crypto→M-Pesa P2P fallback.

## Regulatory guardrails (OPERATIONS_NOTES.md Part 3 — counsel-marked)
- **MFF/CFTC:** dismissed for *regulator misconduct* (May 2025), NOT a merits vindication. Never describe
  as "proven fraud" or "vindicated". Design so we can't be the counterparty winning when traders lose.
- **2024 MetaQuotes crackdown** → we are NOT on MT4/MT5; our internal engine is the server-side rule
  engine; PlatformAdapter fronts DXtrade/cTrader/Match-Trader/TradeLocker + Rithmic/Tradovate/TopstepX
  later.
- **CONSOB/FSMA/CNB:** simulated-only needs no CNB permit; regulators warn against gamified "retry-forcing"
  designs & non-payment — our honesty architecture + banned patterns target exactly these.
- **CME data licensing:** live CME data needs a licence + per-subscriber reporting → synthetic futures
  feed is the dev/demo default, live data flagged off.

## Gotchas discovered
- (Carry from Broaker) npm sandbox blocks native install scripts (argon2, prisma engines, esbuild) —
  approve via `npm approve-scripts`. No Docker/pnpm in dev sandbox → npm workspaces + embedded-Postgres
  dev path. SQLite corrupts NUMERIC → don't use it for money.

## Per-phase changelog
- **Phase 5 — Payouts, KYC & backoffice** (COMPLETE pending review, 2026-08-15): Money OUT. New modules:
  `payouts` (PayoutService: eligibility net/split/min + consistency via computeObjectives; request→KYC
  gate; **maker-checker** prepare(PAYMENTS)+approve(COMPLIANCE, must differ)→posts DR expense:trader_payouts
  / CR liability:trader_payout_payable; execute→B2C rail (SimulatedB2CProvider / MpesaB2CProvider behind
  LIVE_PAYOUTS)→idempotent result settles liability→psp:mpesa:clearing, **resets sim balance to initial**,
  FUNDED_ACTIVE, PAYOUT cert; reject reverses; ledgerPreview), `kyc` (submit/status/review, releases
  KYC_REQUIRED payouts on approve; demo = metadata only), `fraud` (multi_account_ip/purchase_velocity/
  inverse_trade_correlation → human review queue), `admin` (RBAC per route: payout queue, KYC, breach
  review + **dual-approval override** [2 distinct approvers; evidence immutable], fraud desk, finance
  [ledger explorer/revenue/invariant], audit, evaluations, affiliates/coupons + affiliate payout). Schema:
  Payout.preparedBy, BreachOverride model, ALLOWED BREACHED→ACTIVE. Frontend: trader /dash/payouts +
  /dash/kyc; /admin/** backoffice (restrained shell). Seed: staff payments@/compliance@/risk@ + pending
  KYC + demo fraud signals. **Verified:** backend tsc✓ eslint✓ 103 vitest✓ (payout-lifecycle e2e: funded→
  request→KYC→prepare→approve→execute→PAID + sim reset + ledger correct each step; two-person enforced;
  breach override dual-approval; invariant); frontend tsc✓ build✓ (26 routes); verify:phase5 headless
  (payable $3420, KYC gate, two-person enforced, PAID, sim reset $50k, ledger balanced). Deferred (noted):
  real KYC file upload/signed URLs (P7), programs-studio visual diff (P6/7), admin UI polish (P6), live
  B2C creds (flag-gated). → **STOP POINT 5**.
- **Phase 4 — Checkout & real-money intake** (COMPLETE pending review, 2026-08-15): The first
  real-money phase. New `payments` module (ported from Broaker's Daraja): PaymentProvider +
  SimulatedMpesaProvider (self-delivers callback ~2s) + MpesaDarajaProvider (OAuth+STK, LIVE_PAYMENTS+keys
  gate) + card/crypto stubs + Daraja envelope parser. PurchaseService: quote (coupon-validated), purchase
  (STK), **idempotent handleStkCallback** (key=CheckoutRequestID; pre-check + payment_events unique +
  P2002 catch) — one tx posts fee (DR psp:mpesa:clearing / CR revenue:challenge_fees), redeems coupon,
  accrues affiliate commission (DR expense:affiliate_commissions / CR liability:affiliate_payable), and
  **auto-provisions** (LifecycleService.provision made tx-aware, `{tx, purchaseId}`) — atomic, so replay
  is a no-op. refund posts reversing entries + REFUNDED. CouponService (percent/fixed), AffiliateService,
  ReconciliationService. Public POST /payments/mpesa/callback + authed /checkout endpoints. Fees priced
  USD; M-Pesa charges KES equivalent (×USD_KES_RATE); ledger records USD; sim balances untouched. Lifecycle
  ALLOWED += ACTIVE→REFUNDED. Frontend: 3-step /checkout (program→coupon/price→M-Pesa STK live status→
  success w/ credentials), /affiliates, ?ref= cookie attribution, Buy CTAs wired. Seed += WELCOME20 (20%)
  + affiliate DEMO10 (10%). **Verified:** backend tsc✓ eslint✓ 100 vitest✓ (checkout-idempotency: callback
  ×5 → one entry/one account, concurrent race, refund reversal, ledger property invariant; coupon + Daraja
  envelope pure specs); frontend tsc✓ build✓ (18 routes); verify:phase4 headless (WELCOME20 $540→$432,
  auto-provisioned ACTIVE, ledger balanced, replay idempotent). → **STOP POINT 4**.
- **Phase 3 — Rules engine + lifecycle + dashboard** (COMPLETE pending review, 2026-08-14): The
  enforcement heart. **Pure core** (`rules-engine/`): evaluators.ts (all rule types over EvalContext,
  Decimal), watermark.ts (trailing floor + monotonic lock-at-initial), day-boundary.ts (dayKey/
  isBoundaryMinute, DST-correct, boundary-second → new day). Property-tested vs reference.ts (4k random
  paths — engine breaches match exactly) + trailing EOD/intraday/lock matrix + consistency remainder +
  DST/exact-second. **Stateful** (`evaluations/`): EvaluationService (computeObjectives + ~1Hz enforce
  loop: intraday watermark, breach, phase-pass, inactivity expiry), BreachService (immutable evidence
  pre-close → BREACHED → close-all → lock; breach_records DB trigger blocks edit/delete), SnapshotJob
  (60s boundary → DailySnapshot + day-anchors + EOD watermark), LifecycleService (transition map,
  provision, passPhase w/ sim reset + PhaseResult + Certificate). Schema +: EvalAccount.watermark/
  dayAnchorBalance/dayAnchorEquity, Program.dayBoundaryTime; breach_immutability.sql. GET /accounts +
  /accounts/:id (objectives, breach evidence, timeline, payout math). Seed: 3 demo scenario accounts
  (ACTIVE mid-challenge, BREACHED w/ evidence, FUNDED payout-eligible). Frontend: **Objectives Instrument**
  (equity vs target/floor/daily lines + reset countdown), objective checklist, breach view, payout card,
  /dash cards + /dash/accounts/[id]. **Bug fixed** (verify caught it): trading.snapshot now allows
  READONLY accounts so breached-account dashboards render. **Verified:** backend tsc✓ eslint✓ 88 vitest✓
  (incl. lifecycle-scenarios embedded-PG e2e: daily-loss + trailing breach, phase-pass→FUNDED, evidence
  immutable, ledger 0 lines); frontend tsc✓ build✓ (16 routes); verify:phase3 headless (3 demo accounts
  render objectives/breach/payout, ledger 0). Note: objective-proximity colors on the terminal account
  bar deferred (dashboard is the P3 surface); WS objectives push replaced by 2s polling. → **STOP POINT 3**.
- **Phase 2 — Sim venue** (COMPLETE pending review, 2026-08-14): Reused Broaker `market-data`, `trading`,
  `gateway` (rebranded), extended for **futures**. market-data: `feed/sessions.ts` (FX weekend + CME
  Globex sessions incl. daily maintenance halt, DST-correct via Intl), futures anchors, futures tick-grid
  price snapping in the tick handler, instrument DTO exposes futures fields. engine: added `futuresMargin`
  (per-contract $) + `futuresPnl` (Δprice/tick×tickValue×contracts) — proven equal to `floatingPnl` with
  contractSize=multiplier, so P&L reuses floatingPnl. **Honest-architecture change:** TradingService close
  path increments the sim `TradingAccount.balance` column (game state) instead of posting to the ledger;
  `balance()`/snapshots read the column (fresh from DB); LedgerService dropped from TradingService. Futures
  branches: per-contract margin (ignore leverage), skip swap, integer contracts, tick slippage. Gateway
  attached at /ws in main.ts; MarketData/Trading/Gateway wired into app.module. Frontend: re-added
  api.ts market/trading surfaces (Instrument w/ futures fields) + ws.ts + stores; ported terminal with a
  futures branch in the order ticket (contract stepper, per-contract margin, tick value), /trade pages
  trading the demo sim account, dash terminal link. **Verified:** backend tsc✓ eslint✓ 63 vitest✓ (incl.
  27 engine tests w/ ES/MES/NQ/YM/RTY/CL/GC tick-math + `futuresPnl==floatingPnl` identity, 10 Globex
  session tests); frontend tsc✓ next build✓ (15 routes); **`verify:phase2` headless e2e** — two WS clients
  stream EURUSD+ES coalesced ~4/s, and an ES 2-contract order updated the sim balance by exactly the
  realized P&L with **0 ledger journal lines**. → **STOP POINT 2** (awaiting review).
- **Phase 1 — Foundation** (COMPLETE pending review, 2026-08-14): npm-workspaces monorepo
  (`backend/`, `frontend/` lowercase per brief), docker-compose (pg16/redis7), documented `.env.example`,
  `docs/ARCHITECTURE.md` + `README.md`. **Reused from ../Broaker** (rebranded): `common/*` (config,
  prisma, redis+in-proc shim, zod pipe, error filter, crypto, money/decimal), `auth`+`users`+`audit`
  (argon2id, two-step TOTP, hashed sessions, RBAC), `ledger` core, and the whole frontend shell (UI
  primitives, api/cn/format, auth flow). **Written fresh:** rate-limit guard (Redis fixed-window on auth
  — Broaker had none); Prisma schema v1 (core reused + futures Instrument fields + prop layer:
  Program/ProgramPhase/RuleSet/EvalAccount + scaffolds); the honest-by-design vertical — `rules-engine`
  (typed rule-set zod schema, canonical hash, RULEBOOK generator) + `programs` module (catalogue,
  generated rulebook API, append-only versioned publishing); seed (19 instruments incl. 11 futures with
  correct tick specs, 12-account chart of accounts, admin+TOTP, demo client, 4 programs each with a
  published v1 ruleset, 1 demo eval account pinned to v1, 4 labelled-demo leaderboard rows); Aurum Funded
  `tokens.css` + wordmark + disclosure footer band; marketing home (Objectives-Instrument teaser +
  DB-rendered stats band, demo labelled), `/programs`+`/programs/[slug]`, **`/rules` (generated from
  data)**, `/legal/[doc]` (counsel drafts), register/login/2FA, gated `/dash`.
  **DB-level rule-set immutability:** Postgres trigger `prisma/sql/ruleset_immutability.sql` (blocks
  UPDATE/DELETE), applied in dev-server after `db push` + reusable as a migration. **Verified:** backend
  tsc✓ eslint✓ 22 vitest✓ (incl. embedded-Postgres immutability integration test: raw UPDATE/DELETE
  throw; version-bump appends, history intact); frontend tsc✓ next build✓ (14 routes); `verify:phase1`
  throwaway-PG e2e (schema→seed→rulebook→smoke) ✓. **Gotcha:** dev embedded-PG on **port 5434** (not
  5433) to coexist with the running Broaker sibling. → **STOP POINT 1** (awaiting review).
- **Phase 0 — Research & design direction** (COMPLETE pending review, 2026-08-14): Reused Aurum Markets
  broker repo confirmed at ../Broaker (market-data, trading engine, ledger, payments, tokens, UI
  primitives — reuse map above). Five parallel research streams (prop-firm UI/pricing, trader platforms +
  MetaQuotes crackdown, rule taxonomies + unit economics, regulatory history + CME licensing, cashflow +
  payouts), all sourced with uncertainty flags. Deliverables written: docs/DESIGN_NOTES.md,
  docs/OPERATIONS_NOTES.md, docs/BRAND.md. Design direction chosen (Aurum Funded, amber-gold sibling,
  Objectives Instrument signature) + self-critiqued vs banned patterns. Corrected the master brief's MFF
  framing (dismissed for regulator misconduct, not merits). → **STOP POINT 0** (awaiting review).
