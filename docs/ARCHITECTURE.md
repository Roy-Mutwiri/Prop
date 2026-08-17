# ARCHITECTURE.md — Aurum Funded

> Living technical overview. Updated each phase. Phase 1 (foundation + programs/rulesets/rulebook) is
> in place; later sections describe the intended shape and are marked _(later phase)_.

## Monorepo

```
aurum-funded/
├── docker-compose.yml         # postgres:16, redis:7 (Docker dev path)
├── docs/                      # DESIGN_NOTES · OPERATIONS_NOTES · BRAND · ARCHITECTURE · RULEBOOK (generated)
├── backend/                   # NestJS on Fastify + Prisma + Redis + BullMQ (later) + ws (P2)
└── frontend/                  # Next.js App Router + Tailwind(tokens) + TanStack Query + Zustand
```

npm workspaces (`backend`, `frontend`). Reuses the Aurum Markets broker (`../Broaker`) for common
plumbing, auth, ledger, and (P2) the market-data + trading engine.

## Backend

- **NestJS on Fastify.** REST under `/api/v1`, global `HttpExceptionFilter` → error envelope
  `{ error: { code, message, details } }`. CORS with credentials; httpOnly session cookies.
- **Prisma / PostgreSQL 16.** Money is `Decimal` (NUMERIC) end to end. **Only real cash events touch the
  double-entry ledger** (`ledger_accounts`/`journal_entries`/`journal_lines`); **simulated account
  balances are game state**, never ledger rows.
- **Redis** via `RedisService` — real ioredis, or an in-process shim (`REDIS_DRIVER=memory`) for the
  no-Docker dev path. Backs the rate limiter now; pub/sub for the WS gateway in P2.
- **Two dev paths:** `docker-compose` (Postgres/Redis) or `npm run dev:backend` — a no-Docker launcher
  (`scripts/dev-server.ts`) that boots an **embedded Postgres** (port **5434**, to coexist with the
  sibling broker on 5433), pushes the schema, applies the immutability trigger, and seeds on first run.

### Modules (Phase 1)
- `common/*` — config (zod `validateEnv`), Prisma, Redis (+shim), zod pipe, error filter, crypto
  (HMAC signed tokens for the 2FA challenge), `money/decimal` (precision 40, banker's rounding),
  `rate-limit` (Redis fixed-window guard on auth endpoints).
- `auth` + `users` + `audit` — argon2id, two-step TOTP, hashed session cookies, session revoke,
  RBAC (`@Roles`/`RolesGuard`, roles CLIENT/SUPPORT/RISK/COMPLIANCE/PAYMENTS/ADMIN), append-only audit.
- `ledger` — double-entry core (`post`/`balance`/`globalInvariant`), real money only.
- `rules-engine` — the typed **rule-set schema** (zod discriminated union), canonical hashing, and the
  **RULEBOOK generator** (rule data → structured object + Markdown). No evaluators yet _(P3)_.
- `programs` — program catalogue + generated rulebook API; append-only **rule-set publishing**
  (new version + hash; never mutates).
- `meta` — public `/health` and `/config` (brand + demo/live flags).

### The honest-by-design guarantees (Phase 1)
1. **Rules are data.** A `RuleSet.rulesJson` is a typed document; `/rules`, `docs/RULEBOOK.md`, and
   (P3) the evaluators all derive from it — marketing can't contradict the engine.
2. **Rule-sets are immutable + versioned + pinned.** A Postgres trigger
   (`prisma/sql/ruleset_immutability.sql`) raises on any `UPDATE`/`DELETE` of `rule_sets`. New rules →
   a new version; an `EvalAccount` pins `ruleSetVersion` at purchase forever. Proven by the
   `test/ruleset-immutability.spec.ts` integration test (embedded Postgres).

## Frontend

- **Next.js App Router**, Tailwind consuming CSS-variable **tokens only** (`src/styles/tokens.css`,
  Aurum Funded palette + the threshold palette `--target`/`--daily`/`--floor`). `next/font`
  (Fraunces/Inter/Roboto Mono). `/api/:path*` rewrite → backend (same-origin cookies).
- **TanStack Query** (server state) + **Zustand** (realtime, P2). Auth gating is a client-side
  `me`-query (no middleware).
- **Surfaces (Phase 1):** marketing home (signature Objectives-Instrument teaser + DB-rendered stats
  band, demo values labelled), `/programs` + `/programs/[slug]` (from data), **`/rules`** (generated
  rulebook), `/legal/[doc]` (counsel-review drafts), register/login/2FA, gated `/dash` shell.

## Data model (Phase 1 highlights)
Core (reused): `User`/`Session`/`Kyc*`, `Instrument` (extended with futures fields:
`tickSize`/`tickValue`/`contractMultiplier`/`perContractMargin`/`microOfSymbol`/`sessionTz`),
`TradingAccount` (sim venue), `Order`/`Position`/`Trade` (sim, P2), ledger tables, `PaymentEvent`,
`AuditLog`, `Notification`. Prop layer: `Program`/`ProgramPhase`/`RuleSet`, `EvalAccount`
(+`EvalAccountEvent` timeline), and scaffolds for `DailySnapshot`, `BreachRecord`, `PhaseResult`,
`Purchase`, `Payout`, `Certificate`, `Coupon`, `Affiliate*`, `FraudSignal`, `LeaderboardEntry`.

## Sim venue (Phase 2)
- **market-data** (`modules/market-data`): `FeedAdapter` emits raw mids; `SimulatedFeed` mean-reverting
  walk with per-market session closures (`feed/sessions.ts` — FX weekend + **CME Globex** Sun 18:00→Fri
  17:00 ET with the daily 17:00–18:00 ET maintenance halt, DST-correct via `Intl`). `MarketDataService`
  applies FX spread markup or **futures tick-grid snapping**, publishes `QuoteFrame{t,s,b,a}` to the
  Redis `quotes` channel + `quote:{symbol}` LVC, and rolls 1m candles.
- **trading** (`modules/trading`): pure `engine.ts` (Decimal) — FX margin/P&L/pip/swap/stop-out plus
  **futures** `futuresMargin` (per-contract $) and `futuresPnl` (`Δprice/tickSize × tickValue ×
  contracts`, proven equal to `floatingPnl` with `contractSize=multiplier`). `TradingService`:
  per-account mutex, market/limit/stop fills, SL/TP, worst-first stop-out, an events EventEmitter, and
  1 Hz snapshots. **Honest rule:** realized sim P&L increments the sim account's `balance` column (game
  state) — it NEVER touches the ledger. Futures branch: per-contract margin, integer contracts, no swap,
  tick slippage. `AccountEngine` drives the ~1 Hz loop (swap rollover skips futures).
- **gateway** (`gateway/quotes.gateway.ts`, attached at `/ws`): public quotes (`{op:subscribe}` →
  `{type:quotes,frames}`, 250 ms coalesce ≤4/s, snapshot-on-subscribe from LVC) + a private account
  channel (cookie-authed `{op:watchAccount}` → 1 Hz `{type:account}` snapshots + `{type:accountEvent}`).
- **Terminal** (`frontend .../trade/[symbol]`): watchlist, `lightweight-charts`, order ticket (FX lots
  vs **futures contract** sizing with per-contract margin + tick value), positions, account bar. Rides
  the reconnecting WS singleton (`lib/ws.ts`) + Zustand quote/account stores.

## Rules engine + lifecycle (Phase 3)
- **Pure core** (`rules-engine/`): `evaluators.ts` (Decimal, no DB — all rule types over an
  `EvalContext`), `watermark.ts` (trailing floor + lock-at-initial, monotonic), `day-boundary.ts`
  (`dayKey`/`isBoundaryMinute`, DST-correct; the boundary second counts for the new day). Property-tested
  against a straight-line `reference.ts` over thousands of random equity paths.
- **Stateful** (`evaluations/`): `EvaluationService` (`computeObjectives` + a ~1 Hz enforcement loop:
  intraday watermark, breach → `BreachService`, pass → `LifecycleService.passPhase`, inactivity expiry),
  `BreachService` (captures immutable evidence pre-close → BREACHED → close all → lock sim; a Postgres
  trigger blocks edits/deletes of `breach_records`), `SnapshotJob` (60 s; DailySnapshot + day-anchors +
  EOD watermark at each program boundary), `LifecycleService` (explicit transition map, `provision`,
  `passPhase` with sim reset + PhaseResult + Certificate). Sim stays game state — none of this touches
  the ledger.
- **Dashboard API**: `GET /accounts` (at-a-glance objectives) + `GET /accounts/:id` (full objectives,
  breach evidence, lifecycle timeline, funded payout math). The dashboard polls every 2 s and reuses the
  account WS channel for live equity.
- **Frontend**: the signature **Objectives Instrument** (`components/dashboard/objectives-instrument.tsx`
  — equity curve vs gold target / red DD-floor / amber daily-loss lines + reset countdown), the live
  objective checklist, the breach evidence view, and the funded payout-eligibility card; `/dash` account
  cards + `/dash/accounts/[id]` detail.

## Checkout & real-money intake (Phase 4)
- **`payments` module** — the first real-money vertical (ported from the broker's Daraja integration).
  `PaymentProvider` (STK push only; confirmation via webhook): `SimulatedMpesaProvider` (default; the
  service self-delivers a success callback ~2s later), `MpesaDarajaProvider` (OAuth + STK, behind
  `LIVE_PAYMENTS && MPESA_CONSUMER_KEY`), `Card`/`Crypto` stubs.
- **`PurchaseService`** — `quote` (coupon-validated price), `purchase` (create Purchase → STK), and the
  **idempotent `handleStkCallback`**: keyed on `payment_events.idempotencyKey = CheckoutRequestID`
  (pre-check + DB-unique + P2002 catch), one transaction posts the fee entry (DR `psp:mpesa:clearing` /
  CR `revenue:challenge_fees`), redeems the coupon, accrues the affiliate commission (DR
  `expense:affiliate_commissions` / CR `liability:affiliate_payable`), and **auto-provisions** the eval
  account (`LifecycleService.provision({tx, purchaseId})`) — all atomic, so a replayed callback is a
  no-op. `refund` posts balanced reversing entries + REFUNDED states. `CouponService`, `AffiliateService`,
  `ReconciliationService` (hourly invariant + purchase↔entry match).
- **Controllers**: public `POST /payments/mpesa/callback` (Daraja envelope parser); `GET /checkout/quote`
  (public), `POST /checkout` + `GET /checkout/:id` (authed), `POST /checkout/:id/refund` (RISK/ADMIN).
- **Money currency**: fees priced in USD; the M-Pesa STK amount is the KES equivalent (× `USD_KES_RATE`);
  the ledger records USD. Sim balances remain game state — none of this touches them.
- **Frontend**: 3-step `/checkout` (program → coupon/price → M-Pesa STK with live status states →
  success screen with credentials); `/affiliates`; `?ref=` attribution captured to a cookie.

## Payouts, KYC & backoffice (Phase 5)
- **`payouts` module** — money OUT. `PayoutService`: `eligibility` (net = balance − initial; payable =
  net × split; minimum + consistency gates, reusing `computeObjectives`); `request` → KYC gate
  (`KYC_REQUIRED` | `UNDER_REVIEW`); **maker-checker** `prepare` (PAYMENTS) then `approve` (COMPLIANCE,
  must differ) which posts DR `expense:trader_payouts` / CR `liability:trader_payout_payable`; `execute`
  → the B2C rail (`SimulatedB2CProvider`, or `MpesaB2CProvider` behind `LIVE_PAYOUTS`) → idempotent
  result callback settles DR `liability:trader_payout_payable` / CR `psp:mpesa:clearing`, **resets the
  sim balance to initial**, returns the account to FUNDED_ACTIVE, and issues a PAYOUT certificate.
  `reject` reverses. The exact journal entry is previewable (`ledgerPreview`).
- **`kyc` module** — gated at first payout; `submit`/`status`/`review`; on approval, releases waiting
  payouts. (Demo records document metadata only; real file bytes + signed URLs are P7.)
- **`fraud` module** — signal generation (`multi_account_ip`, `purchase_velocity`,
  `inverse_trade_correlation`) → a human review queue; enforcement is always a human decision, audited.
- **`admin` module** — RBAC per route (SUPPORT/RISK/COMPLIANCE/PAYMENTS/ADMIN): payout queue, KYC review,
  breach review + **dual-approval override** (two distinct approvers; breach_records stay immutable),
  fraud desk, finance (ledger explorer, revenue summary, invariant/reconciliation), audit log,
  evaluations search + manual transition, affiliates/coupons + affiliate commission payout.
- **Frontend**: trader `/dash/payouts` (eligibility + request + KYC states + history) and `/dash/kyc`
  wizard; `/admin/**` backoffice (restrained shell, utilitarian tables + workflows) — payouts,
  kyc, breaches, fraud, finance, evaluations, audit.

## Later phases (intended shape)
- **P4 checkout / money-in:** ledger flows, payments (M-Pesa Daraja sandbox first), coupons, affiliate
  attribution, auto-provisioning, receipts.
- **P5 payouts / KYC / backoffice:** eligibility → request → KYC gate → maker-checker → rail, admin
  modules, fraud desk. **P6** marketing/leaderboard/certificates. **P7** hardening.
