# Aurum Funded

A transparent-by-design **proprietary-trading-firm platform** — FX + futures evaluations, funded
(simulated) accounts, and real profit-split payouts. Sibling to the Aurum Markets broker. Built
**demo-first**: simulated trading throughout, sandbox payments, real payout rails behind explicit env
flags that stay off by default.

> **Simulated trading. Real payouts.** All accounts operate in a simulated, non-executing environment.
> Payouts are a reward for simulated performance, paid from company funds. Not a broker or adviser.

## Quick start (no Docker required)

```bash
npm install                 # workspaces: backend + frontend
npm run prisma:generate
npm run dev                 # backend (embedded Postgres :5434) + frontend (:3000)
```

Then open http://localhost:3000. Demo logins (seeded, labelled demo):
- Client: `demo@aurumfunded.com` / `Aurum#Demo1`
- Admin (TOTP): `admin@aurumfunded.com` / `Aurum#Admin1` (the seed prints the otpauth URI)

With Docker instead: `docker compose up -d` then `npm run dev:docker`.

## Useful commands
- `npm run test` — backend tests (incl. the DB-level rule-set immutability test).
- `npm run typecheck` / `npm run lint` — both workspaces.
- `npm run rulebook` — regenerate `docs/RULEBOOK.md` from the rule data.
- `npm run verify:phase1 -w backend` — end-to-end check on a throwaway Postgres (schema → seed →
  rulebook → smoke), touching nothing else.

## Honest-by-design (the whole point)
- **Rules are data.** `/rules`, `docs/RULEBOOK.md`, and the engine all derive from one typed rule-set
  document — marketing can't contradict enforcement.
- **Rules are immutable, versioned, and pinned to your account at purchase** — a Postgres trigger makes
  retroactive rule changes impossible at the database layer (see `docs/ARCHITECTURE.md`).
- **Only real cash touches the ledger**; simulated balances are game state.

## Demo vs production-real (current: Phase 1)

| Area | Demo (now) | Production-real (later, flagged) |
|---|---|---|
| Trading | Simulated always (by design) | Simulated always — never real capital |
| Market data | Synthetic feed _(P2)_ | Live CME needs a licence + per-subscriber reporting (`LIVE_MARKET_DATA`) |
| Payments (fees) | Sandbox _(P4)_ | M-Pesa Daraja / card / crypto (`LIVE_PAYMENTS`) |
| Payouts | Sandbox _(P5)_ | M-Pesa B2C / crypto / Wise (`LIVE_PAYOUTS`) |
| Stats / leaderboard | Seeded rows **labelled "demo data"** | Rendered from real data only — never fabricated |
| Legal pages | Draft, marked for counsel | Counsel-reviewed before any real-money launch |

## Docs
`docs/DESIGN_NOTES.md` · `docs/OPERATIONS_NOTES.md` · `docs/BRAND.md` · `docs/ARCHITECTURE.md` ·
`docs/RULEBOOK.md` (generated). Project memory & conventions: `CLAUDE.md`.
