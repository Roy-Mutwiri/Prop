# OPERATIONS_NOTES.md — Aurum Funded

> Phase-0 research deliverable (2 of 3). Business model, rule taxonomies, regulatory history, and the
> real-money cashflow lifecycle. This is the **source document for the rules engine** (brief §6.3) and
> the **ledger/payments/payouts design** (§6.6). Figures are mid-2026 snapshots; where firms disagree
> or a page 403-blocked scraping, items are flagged **⚠ verify**. Regulatory sections are **flagged for
> counsel** — nothing here is legal advice.
>
> Reference firms: FTMO, Topstep, Apex Trader Funding, MyFundedFutures (MFFU), FundedNext, The5ers,
> Funding Pips, E8 Markets.

---

## PART 1 — BUSINESS MODEL & UNIT ECONOMICS

### 1.1 What the business actually is
Traders buy an **evaluation** (a software/skills-assessment service), trade a **simulated** account
under published rules, and on passing get a **funded (still simulated)** account with a **profit split
paid from company funds**. The only real money that moves is **(a) fees IN** and **(b) payouts +
refunds + affiliate commissions OUT**. "Capital" is never real; sim equity is game state.

This is the honest architectural line the whole platform is built on (brief principle #1):
> **Simulated account balances are NOT ledger entries.** Sim equity is game state. Only real cash events
> touch the double-entry ledger. A trader's "payout" becomes a real *liability* only at the moment it is
> **approved** (§4.3).

### 1.2 Fees (the revenue engine)
- **Forex/CFD — one-time refundable fee per attempt.** FTMO ~€89–€1,080 ($10k–$200k); FundedNext
  ~$32–$549; Funding Pips ~$36–$529; The5ers $39–$545; E8 One $48–$1,998 ($5k–$500k).
- **Futures — historically monthly subscription + one-time activation on funding.** Topstep
  $49/$99/$199 per month (+$149 activation) or a no-activation path ($95/$149/$229/mo). MFFU monthly
  ~$97–$477, $0 activation. **Apex flipped to a one-time eval fee in "4.0" (2026-03-01)** (~$20–$599)
  + $85–$130 lifetime activation.
- **Reset fees:** Apex ~$80 (unlimited); most forex firms require a discounted repurchase.

### 1.3 Pass rates & payout ratios (industry estimates — directional, not audited)
- **5–14%** of entrants pass a challenge; FTMO cites ~**9–10%** on the 2-step.
- Only ~**7%** of all entrants ever receive a payout; **~70% of failures are drawdown breaches**, not
  missed targets.
- **Profit splits:** 80% baseline → 90% common → up to 100% (promos / first-payout). Topstep & Apex:
  **100% of the first $10k–$25k**, then 90/10. Funding Pips ties split to payout *speed* (60% weekly →
  100% monthly).

### 1.4 Why affiliates & coupons dominate acquisition
~**30–50% of every challenge fee goes to marketing.** Affiliate programs run CPA / RevShare / hybrid at
**10–30%** (RevShare to 40%, often **lifetime** on renewals/upgrades). Eval revenue is front-loaded and
pass rates low, so firms compete on **perpetual discounting** — the "list price" is largely notional
(Apex routinely 40–90% off). **Our stance:** coupons and affiliates are first-class, but discounts are
honest/time-bounded and no urgency theatre is used (see DESIGN_NOTES §5).

### 1.5 Scaling plans
FTMO to ~$400k/account; The5ers Hyper Growth doubles at each 10% target up to $4M; Apex up to 20 active
accounts; Apex/MFFU start funded traders at **half contract size** until a drawdown cushion is built.

---

## PART 2 — RULE TAXONOMY (the rules-engine specification)

**Engine principle:** rules are **data** (a versioned `rule_set` JSON), pinned to the account at
purchase, evaluated in Decimal. Everything below maps to a rule *type* with parameters. Firms differ
most on **daily-loss anchor** and **trailing-drawdown basis/lock** — those two are load-bearing.

### 2.1 Profit target (phase pass)
- Forex %: FTMO 10%→5% (2-step) / 10% (1-step); FundedNext 8%→5%; Funding Pips 8%→5%; The5ers 10%→5%;
  E8 One 6% (configurable to 21%).
- Futures $ ≈ 6% of size: $50k→$3,000, $100k→$6,000, $150k→$9,000 (Topstep/Apex/MFFU aligned).
- **Pass = closed `balance ≥ initial × (1 + target_pct)` AND min-trading-days met AND no consistency
  violation. Floating profit NEVER passes a phase.** Funded futures accounts have *no* target — gated by
  consistency + winning-day rules instead.

### 2.2 Daily loss limit — anchor semantics (LOAD-BEARING)
Three anchor models exist; the **breach test always runs on live equity** (balance + floating P&L),
but the **anchor** (the floor's reference) differs:

| Anchor model | Floor reference | Behaviour | Firms |
|---|---|---|---|
| **day-start balance** | prior-day *closing balance* | banked realized profit widens today's room; a floating winner carried over the reset does NOT raise the floor | **FTMO, FundedNext** |
| **max(day-start balance, day-start equity)** | higher of the two snapshots at reset | unrealized profit carried over the boundary *does* lift the anchor (stops anchor-gaming) | **The5ers, Funding Pips** |
| **session-start balance** (futures) | balance at session open | realized + unrealized both count intraday | **Topstep, Apex-EOD** |

Percentages: FTMO 5% (2-step) / 3% (1-step); FundedNext 5% / Lite 4% / 1-step 3%; The5ers 5% (hard) /
Growth 3% (soft pause); Funding Pips 5% / Flex 4% / Pro 3%; E8 One 3% (⚠ exact anchor undocumented);
Topstep $1k/$2k/$3k (optional in Combine, mandatory on live funded); Apex EOD $500–$2k, **Intraday
accounts have NO daily limit**; MFFU none (Builder-50k $1k soft pause).

**Day boundary timezone (handle DST correctly, test the transition days + a fill at exactly the
boundary second):**
- **Futures convention: 17:00 America/New_York** (Globex session open; Topstep uses 17:00 *Central* =
  18:00 ET — configurable per program).
- **FX convention: midnight CE(S)T** (FTMO) or 17:00 NY / 00:00 UTC+3 (FundedNext, Funding Pips — same
  instant). The5ers is the outlier on MT5-server GMT+2/+3 midnight.
- **⇒ Engine: day boundary is a per-program timezone parameter.** A daily-snapshot job at each boundary
  records `{balance, equity, watermark, traded_today}` — the anchor for daily rules.

Engine rule: **breach when `equity_now < anchor − limit`**, where `anchor` ∈ {day-start balance,
max(balance,equity)} and `limit = pct × (initial | anchor)` — all configurable per program.

### 2.3 Max drawdown — static vs trailing (THE critical one)

**STATIC** — fixed floor `initial × (1 − dd%)`, never moves. FTMO 2-step 10%; FundedNext 10% (Lite 8%,
1-step 6%); The5ers 10% (Growth 6%); Funding Pips 10% (1-step/Flex 12%, Pro 6%); E8 Pro v2 8%.
→ Engine: **breach when `equity_now < initial × (1 − dd_pct)`.**

**TRAILING** — the watermark/floor ratchets up with account growth. Two sub-types + a lock point:

- **INTRADAY trailing** — `watermark = max` over account life of **live equity highs** (every tick). A
  paper peak of +$2,000 raises the floor $2,000 *permanently* even if you close flat. Strictest. This is
  the **Apex "trap."**
- **EOD trailing** — `watermark = max` over account life of **day-boundary balance**. Intraday paper
  profit does NOT ratchet it. Materially easier. (FTMO 1-step, Topstep, MFFU Pro, E8 Zero.)

- **lock-at-initial** (optional): once `floor ≥ lock_target`, freeze it forever. **Lock target differs
  by $:** **Topstep = starting balance (no buffer); Apex/MFFU = starting + $100.**

Futures trailing amounts (⚠ **Apex 4.0 changed these** — legacy $50k=$2,500, $150k=$5,000; do not mix):

| Firm | $50k / $100k / $150k | basis | lock |
|---|---|---|---|
| Topstep | $2,000 / $3,000 / $4,500 | EOD balance | starting balance |
| Apex (4.0) | $2,000 / $3,000 / $4,000 (also $25k=$1,000) | Intraday *or* EOD variant | starting + $100 |
| MFFU Rapid | $2,000 / $3,000 / $4,500 | EOD (eval) → intraday (sim-funded) | starting + $100 |

**Engine (precise):** maintain running `peak`. On each update `peak = max(peak, reference)` where
`reference` = intraday equity (intraday mode) or close-of-day balance (EOD mode). `floor = peak −
trail_amount`. If `lock_at_initial` and `floor ≥ lock_target` → freeze floor. **Breach when
`equity_now < floor`** — detection is real-time even for EOD-trail accounts.

### 2.4 Consistency rule (optional)
`largest_single_day_profit ÷ total_profit_since_last_payout ≤ threshold`, checked at **pass or payout**
time (delays/blocks payout rather than failing the account, mostly). To satisfy a 40% cap on a $4,000
best day you need total profit ≥ $10,000.
- FTMO 1-step 50%; FundedNext 40% (Express 15%); Funding Pips 35% (on-demand cycle only); E8 40%;
  Topstep Combine 50% / XFA 40%; Apex **none at eval, 50% on funded** (⚠ replaced legacy 30%); MFFU 50%
  at eval → none once funded.
- **Engine surfaces the exact remainder to the trader** ("you need $X more profit on other days") — the
  anti-opaque guarantee applied to consistency.

### 2.5 Minimum trading days
A **trading day** = a calendar day (in the program timezone) with **≥1 fill inside its boundary**. Some
firms add a **"profitable/winning day"** threshold.
- FTMO 4/phase; FundedNext 5 (1-step 2); The5ers 3 *profitable* days (net ≥ 0.5% of initial); Funding
  Pips 3/phase (Flex 0); E8 One 0; Topstep pass in 2, first payout needs **5 winning days ≥ $150 net**;
  Apex none (4.0; ⚠ legacy 7); MFFU 2 (Builder 1).

### 2.6 Restricted windows
- **News blackout:** typically "no NEW trades within ±2 min of high-impact/Tier-1 events" (FTMO,
  The5ers, MFFU); Funding Pips deducts profit from trades opened/closed within 5 min either side (funded);
  E8 One ±5 min at funded stage; Zero ±10 min hard breach. Engine: optional blackout ±N minutes around a
  **seeded high-impact economic calendar**, violations *flagged or blocked* per config.
- **Weekend holding (forex):** allowed at most firms; **E8 Zero forbids weekend & overnight**. Engine:
  optional weekend-holding prohibition.
- **Flat-by-close (futures):** Topstep flat by 3:10 PM CT; MFFU flat by 4:10 PM ET (but overnight
  permitted on current plans); E8 Zero futures flat by 15:10 CT. Engine: optional mandatory
  **flat-by-HH:MM auto-close**.

### 2.7 Position limits
- Forex: max lots + max open positions.
- **Futures: max contracts by account size, with micros counting 1/10** (MES=0.1×ES). Topstep
  $50k/$100k/$150k = 5/10/15 minis (50/100/150 micros). Engine tracks contract exposure with the
  micro↔mini 1/10 weighting.

### 2.8 Inactivity / expiry
FTMO removed eval time windows (2024); Apex eval 30 days, funded needs ≥2 days of ≥$50 net / 30 days;
E8 open+close ≥1 trade every 60 days (Zero 7). Engine: **no fills for N days → `expired`.**

### 2.9 Prohibited strategies & detection (→ fraud module, human review)
Bans: HFT, latency/gap/reverse arbitrage, tick-scalping under a hold-time floor (e.g. >50% of trades
sub-1-minute), martingale/grid, cross-account & group hedging, copy-trading across the firm's own
accounts, news all-in. **Detection is post-hoc analytics at payout review, not real-time** — which is
why abuses historically surfaced as payout denials. Our design (brief §6.7): signals **score into a
human review queue with evidence**; enforcement is a human, audit-logged decision — never an auto-ban.
Detection methods: trade-duration histograms; fill-timestamp vs feed-timestamp (latency arb);
lot-doubling patterns (martingale); cross-account timing/instrument/direction correlation (group
hedging); device/IP fingerprinting.

### 2.10 On breach (the anti-opaque guarantee)
Atomically: **lock the account → close open sim positions at market → write an immutable `breach_record`
with full evidence (rule, threshold, observed value, equity snapshot, open positions, timestamp) →
notify → surface everything to the trader in full.** No retroactive rule changes are possible because
the ruleset is pinned to the account at purchase (§2.0 engine principle).

---

## PART 3 — REGULATORY & INDUSTRY HISTORY (⚠ flagged for counsel)

This section exists so the platform is **architecturally incapable** of the industry's defining abuses.
Accuracy is paramount; uncertainty is flagged. Nothing here is legal advice.

### 3.1 CFTC v. Traders Global Group ("My Forex Funds") — the defining case
*CFTC v. Traders Global Group Inc. & Murtuza Kazmi*, No. 1:23-cv-11808 (D.N.J.). Complaint filed
**Aug 28, 2023**; announced **Sep 1, 2023** (CFTC Release 8771-23).

Allegations (the "it wasn't real prop trading" theory): MFF marketed trading against third-party
liquidity providers, but the CFTC alleged **MFF itself was the counterparty to substantially all
customer trades** ("your success is our business" / "we only make money when you do" alleged false);
that it **engineered customer losses** via pretextual account terminations, equity-eroding commissions,
and **software causing worse-than-shown fills** (slippage/plugin), and "handicapped" the rare winners.
Scale: **135,000+ customers, $310M+ in fees** since Nov 2021.

**Critical nuance (corrects the master brief):** the case was **dismissed WITH PREJUDICE on May 13,
2025** — but as a **sanction for the CFTC's own willful, bad-faith litigation misconduct** (a Special
Master, retired Judge Jose L. Linares, found the CFTC mischaracterised ~CAD $31.55M of Canadian tax
payments as asset dissipation despite knowing better; ~$3.1M fees ordered against the CFTC). **The fraud
claims were never adjudicated on the merits.** Do **not** characterise MFF as either "proven fraud" or
"vindicated." (Bank was **BMO**, not RBC; finding by a **Special Master**, not a magistrate judge —
both matter for how legal pages describe it.)

**Structural lessons — design so we CANNOT do these things:**
1. **No dealing desk / B-book against our own traders' P&L.** Our sim venue's execution is verifiable
   against the same public price feed the trader sees; there are no asymmetric-slippage plugins.
2. **Separate evaluation-fee revenue from payout liability** so the firm never structurally *wins when a
   funded trader loses.* (Ledger chart of accounts enforces this separation — Part 4.)
3. **Objective, pre-published, non-retroactive rules** (pinned ruleset); no manufactured terminations,
   no hidden fee erosion.
4. **Transparent, auditable trade/execution logs** with the price reference attached.
The through-line: *if a platform's revenue can rise when its customers lose, it has the exact incentive
the CFTC alleged.* Our architecture removes that incentive.

### 3.2 The 2024 MetaQuotes crackdown (why we are NOT on MT4/MT5)
From **Feb 2024**, MetaQuotes pulled MT4/MT5 access from most retail prop firms (via the brokers whose
grey-label licences the firms rode). Reasons (attributed/inferred — MetaQuotes issued no public
statement): prop firms ran challenges on **demo servers** generating MetaQuotes no revenue and breaching
grey-label terms; US-client jurisdiction risk after the MFF action. Timeline highlights: True Forex
Funds terminated ~Feb 2 (later insolvent, ~$1.2M unpaid); Funding Pips paused mid-Feb; FTMO halted US
acquisition ~Feb 18 → moved to **DXtrade**; Top Tier Trader → **TradeLocker**; MetaTrader's prop share
fell ~48%→24% in nine months; ~80–100 firms shut down through late 2025.

**Consequence for us:** the market migrated to **DXtrade, cTrader, Match-Trader, TradeLocker** (forex)
and **Rithmic, Tradovate, TopstepX/ProjectX, dxFeed** (futures) — platforms with **server-side prop
rule engines** (trailing DD, daily loss, phases configured at the account level). Our internal engine
*is* that server-side rule engine; the `PlatformAdapter` layer (brief §6.5) fronts these platforms
later without the rules engine caring which venue produced a trade/equity event.

### 3.3 European regulator warnings (⚠ verify exact wording before quoting)
- **Italy — CONSOB (8 Jul 2024):** "Beware of online trading 'video games'" — warned about funded-trader
  schemes selling access to a **simulated environment**, described as a "finance video game", flagging
  **test difficulty apparently designed to force repeated paid attempts** and **failure to pay out**, plus
  gamified "addiction" mechanics and a regulatory grey area. No firms named.
- **Belgium — FSMA (7 Mar 2024):** "shadow investment game" — prop firms let consumers "trade" without
  their own capital; "do not hold any authorization and therefore are not allowed to provide investment
  services"; "the gaming element … can lead to overconfidence and recklessness." No firms named.
- **ESMA:** no dedicated prop warning found; relevant is the **CFD product-intervention regime** and a
  **12 Jul 2019** warning against inducing retail clients to reclassify as "professional" / using
  third-country entities — directly relevant to evasion tactics.
- **Czech CNB (many firms' domicile, incl. FTMO):** **pure demo/simulated trading is NOT a regulated
  investment service** and needs no CNB permit (3 Oct 2024); real-execution models *can* cross into
  MiFID (6 Jun 2024). This supports the simulated-only posture.
- **Spain CNMV** warned similarly (per CONSOB); no dedicated primary advisory located.

**Takeaway for our copy & product:** the regulators' specific complaints — *tests designed to force
repeat purchases*, *non-payment*, *addiction mechanics* — are exactly what our honesty architecture and
banned-patterns list target. Our marketing must not gamify, must publish pass/payout reality honestly,
and must carry the simulated-trading + not-a-broker disclosures (BRAND.md §4).

### 3.4 Payout-denial controversies (the abuse checklist)
Documented/alleged tactics (⚠ many review-site/forum-grade — verify before naming any firm publicly):
retroactively applying new rules to disqualify winners; consistency rules applied after the fact;
denying payouts on vague terms-violation grounds; hidden/undisclosed profit caps; banning "prohibited
strategies" only *after* a payout request; mass "breaches"/closures during outages; pausing all payouts
under "audit" (The Funded Trader paused Mar 28 2024, ~$2M+ then reportedly $10M+ backlog). Apex: 2023–25
payout delays, a lifetime payout cap, and (per reviews) video-recording requirements; later made "no
more payout denials" a 2026 selling point.
**We engineer these out:** pinned non-retroactive rules; consistency shown live with exact remainder;
transparent caps declared in the ruleset; strategy rules enforced pre-payout via a human queue with
evidence, never as a surprise; breach evidence immutable and trader-visible.

### 3.5 CME market-data licensing (why futures sim uses delayed/synthetic data)
Real-time CME data carries **per-user licensing fees**; delayed (~10-min) and simulated/synthetic feeds
are free/cheap and avoid per-user real-time licensing. A **funded trader is often classified
"professional"** by the exchange, sharply raising fees. **Redistributing** exchange data to end users
disqualifies non-professional status and requires becoming a **licensed distributor/vendor** (sign
CME's ILA/distribution agreement, report & classify each subscriber, pay per-user fees).
Approx real-time monthly per exchange (⚠ 2023–26 snapshots — verify against the current CME fee list):
Non-Professional ~$32–37, Professional display ~$110+, Professional non-display ~$740–$1,219; delayed
~$15 or free.
**Our design default:** the SimulatedFeed's **synthetic futures feed is the dev/demo default** and is
labelled "Simulated (demo)". Displaying live CME data in production requires a CME licence and
per-subscriber reporting — **flagged, off by default**, never enabled without that licence.

### 3.6 The disclosure stack legitimate firms publish (→ BRAND.md, /legal/*)
Standard, illustrative (for counsel to adapt, not copy verbatim):
- **Simulated-trading:** "All accounts (including evaluation and funded) operate in a simulated,
  non-executing environment. No real capital is deployed at any stage." (MFFU); FTMO: "access only to a
  simulated demo account with fictitious capital … all trading takes place exclusively in a simulated
  environment." Topstep: "Simulated trading. Real payouts."
- **Not a broker/adviser:** "…is not a broker-dealer, futures commission merchant, investment adviser,
  or money manager…" (MFFU).
- **Payouts from company funds:** the customer has **no ownership** of any account, capital, or
  "profits"; payouts are a contractual **reward** for simulated performance, paid from the company's own
  funds.
- **CFTC Rule 4.41(b)** hypothetical/simulated-performance disclaimer (verbatim template; applicability
  depends on registration status — confirm with counsel): *"These results are based on simulated or
  hypothetical performance results that have certain inherent limitations… No representation is being
  made that any account will or is likely to achieve profits or losses similar to these being shown."*
  Must be "prominently disclosed and in immediate proximity to the simulated … performance."
- **Refunds:** most eval fees non-refundable; common variant = fee refunded on **first payout**; no
  refund where an account is deactivated for a rules/conduct breach.

---

## PART 4 — CASHFLOW LIFECYCLE (→ ledger, payments, payouts)

### 4.1 Money IN — challenge purchase
Methods: **card** (Stripe/Checkout.com), **crypto/USDT** (very often dominant internationally — Confirmo
claims ~60% of prop crypto payments; TRC-20 USDT is the workhorse), wallets (PayPal/Skrill), bank/local
rails. **For Kenya:** **M-Pesa STK push (Daraja C2B)** is the cleanest local on-ramp — server initiates
STK → customer enters PIN → **webhook callback** confirms → **auto-provision** the challenge account.
Fee is a **one-time upfront capture**; crypto gateways auto-convert to fiat to remove volatility.

Ledger: challenge fee → `psp:{mpesa,card,crypto}:clearing` (debit) / `revenue:challenge_fees` (credit),
settle to `company:cash`. **Webhook-idempotent** (same M-Pesa callback ×5 → one journal entry, one
provisioning) — proven pattern already in the Broaker `payments` module.

### 4.2 Refunds
Standard convention: **fee refunded with the first payout** (FTMO on 2-step; FundedNext moved 1-step to
the 3rd payout for accounts bought on/after Jan 12 2026; The5ers credits 70% of fee to funded equity;
Funding Pips at 4th payout). Also: refund if no trading started within ~7 days; **no refund** on
rules-breach deactivation. Ledger: reversing entries via `liability:refunds_pending`; transition the
account to `refunded`.

### 4.3 Money OUT — payout lifecycle
`generate sim profit → eligibility (cycle/min/consistency gates) → request → KYC gate → maker-checker
review → approve → payout rail → sim balance reset to initial`.
- **Eligibility from sim state:** `net = balance − initial`; `payable = net × split`; cycle + minimum +
  consistency gates.
- **KYC enforced at FIRST payout, not signup** (industry norm): gov ID + proof of address <3 months +
  selfie/liveness (Sumsub/iDenfy-class providers). **Payout account name must match KYC identity.**
- **Maker-checker:** payments initiates, compliance releases; the **exact journal entry is previewed**
  before approval. **On approval, `payable` becomes a real ledger liability** (`expense:trader_payouts`
  / `liability:trader_payout_payable`) — the single moment sim game-state becomes real money.
- **Sim balance resets to initial** after payout (reset-after-payout — must be in the test matrix).

### 4.4 Payout rails, cycles, minimums
- **Rails:** crypto/USDT-USDC (dominant, TRC-20/ERC-20), **RiseWorks** (dominates *futures* payouts —
  MFFU routes all payouts through Rise), **Wise**/ACH/wire, instant tiers (Topstep prop-to-brokerage,
  Visa Direct). **For Kenya: M-Pesa B2C** (Daraja Business-to-Customer) direct to the trader's wallet —
  ideal for small, frequent payouts; requires extra Safaricom approval + a SecurityCredential.
- **Cycles:** FTMO biweekly (14 days) then on-demand; Topstep on-request during CME hours; Apex
  on-demand (5 qualifying days); FundedNext 5–28 days then as short as 5, processed <24h; Funding Pips
  every 5 days; faster payouts often a **scaling reward / higher-split-tier** perk.
- **Minimums:** FTMO $20 bank / $50 crypto; Topstep/Apex $125; Funding Pips $100; MFFU $250+.

### 4.5 Affiliate commissions
Accrue on **confirmed purchases** (% of challenge fee, typically 10–20%, up to 30%+), **last-click**
attribution, cookie window 14–90 days (FTMO 30). Held until past refund/chargeback risk; own payout
queue + minimum. Ledger: `expense:affiliate_commissions` / `liability:affiliate_payable`.

### 4.6 Kenya / M-Pesa angle (our market differentiator)
The big global firms don't yet do native mobile money; the current Kenyan route is **crypto-as-bridge**
(firm pays USDT → trader sells P2P → KES to M-Pesa). Aurum Funded's edge (reusing the Broaker Daraja
integration): a **fully local KES loop — STK-push deposits + B2C payouts** — with **USDT retained as the
global rail** and crypto→M-Pesa P2P as fallback. Note Kenya's **Virtual Asset Service Providers Bill
(Oct 2025)** brings crypto/forex platforms under CMA + CBK oversight (⚠ counsel).

### 4.7 Receipts / invoices / statements
After purchase: order confirmation/receipt (date, amount, currency, method) + account credentials.
On funding: a trader agreement (traders are **independent contractors**, not employees). After payout:
payout confirmation + monthly sim account statements. US traders >$600/yr typically get a 1099-NEC.

---

## PART 5 — ENGINE-CRITICAL FLAGS (verify before freezing constants)
- **Daily-loss anchor map:** FTMO/FundedNext = day-start balance; The5ers/Funding Pips = max(balance,
  equity); futures = session-start balance. Timezone per program (17:00 NY futures / midnight CE(S)T FX).
- **Trailing lock differs by $:** Topstep = starting balance (no buffer); Apex/MFFU = starting + $100.
- **Trailing basis differs:** intraday-equity-peak (Apex intraday, MFFU sim-funded) vs EOD-balance
  (Topstep, MFFU Pro, FTMO 1-step, E8 Zero).
- **2025–26 restructures — don't ingest legacy tables:** Apex 4.0 (2026-03-01), MFFU (Jul 2025), Topstep
  (2026), Funding Pips/E8 rebrands.
- **⚠ Highest-uncertainty, confirm against live dashboards:** E8's exact daily-loss anchor & whether 40%
  consistency applies in-challenge; FundedNext Instant trailing lock; MFFU Rapid eval trail type. These
  are program *parameters*, not engine logic — the engine handles all cases; only the seed constants
  need confirmation.

## Sources
Consolidated from five research streams. Primary: cftc.gov/PressRoom/PressReleases/8771-23 ·
cftc.gov CFTC Special Master R&R (ECF 258) · quinnemanuel.com (dismissal/fees) · law.cornell.edu/cfr/text/17/4.41 ·
consob.it (2024-07-08 notice) · fsma.be (shadow investment game) · esma.europa.eu (CFD intervention) ·
financemagnates.com (MetaQuotes crackdown, CNB positions) · cmegroup.com/market-data/license-data.html ·
ftmo.com/en/trading-objectives · help.topstep.com · apextraderfunding.com/help-center ·
tradecovex.com/guides · intercom.help/rewards-hub · ftmo.com/en/how-ftmo-works · myfundedfutures.com/disclaimer ·
idenfy.com/blog/prop-firm-payout-kyc · confirmo.com/industries/prop-trading · neurobyte.co.ke (Daraja) ·
track360.io (affiliate/payment benchmarks). Full URL lists in the Phase-0 research streams.
