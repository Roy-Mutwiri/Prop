# DESIGN_NOTES.md — Aurum Funded

> Phase-0 research deliverable (1 of 3). What real prop firms look like, and the chosen design
> direction for Aurum Funded. Encoded downstream into `Frontend/src/styles/tokens.css` (Phase 1).
> Sibling to the Aurum Markets broker (`../../Broaker`) — shares its token *family* and voice, but
> is its own product with its own signature element. **No component may ship raw hex; tokens only.**
>
> Research basis: nine firms studied Aug 2026 — FTMO, Topstep, Apex Trader Funding, MyFundedFutures
> (MFFU), FundedNext, The5ers, Alpha Capital Group, E8 Markets, Funding Pips — plus the trader-facing
> platform layer (DXtrade, cTrader, Match-Trader, TradeLocker, Rithmic, Tradovate, NinjaTrader,
> TopstepX/ProjectX, Volumetrica). All figures are mid-2026 snapshots; promo pricing moves constantly.

---

## 0. The single most important finding

The prop-firm field splits cleanly into **professional capital-markets brands** and **aggressive
promo funnels**, and the split is legible at a glance:

- **Professional end (our target): FTMO, Topstep, MyFundedFutures.** Dark base, *one* restrained
  accent, red/green used *only* for profit/loss, big confident numerals, coupons present but quiet.
  Reads like a trading desk.
- **Promo end (our anti-pattern): Apex.** Countdown banners, "90% OFF", stacked crossed-out prices,
  urgency. Reads like a high-volume e-commerce funnel.
- **Middle / "tech-forward" (mixed): FundedNext, E8, Funding Pips.** Cosmic/gradient themes, violet
  and periwinkle accents. Modern but drifts toward the "neon" register we must avoid.

**Design mandate: build the FTMO/Topstep register.** Dark base · single restrained accent ·
functional-only red/green · large tabular numerals · quiet coupons · zero urgency theatre.

---

## 1. The pricing / program grid — the central conversion surface

Two structural archetypes, driven by asset class. **We support both** because Aurum Funded offers
FX *and* futures programs.

### Archetype A — phase-tab + objectives table (forex/CFD)
A toggle for evaluation model (1-Step / 2-Step / 3-Step / Instant), then a table with **account-size
columns** and **rule rows**. Canonical rows:
`Profit Target · Max Daily Loss · Max Overall Loss · Min Trading Days · Profit Split · Leverage · Fee`.

Reference numbers (evaluation phases):

| Firm / model | Sizes | Target | Daily loss | Max loss | Min days | Split | Fee band (one-time) |
|---|---|---|---|---|---|---|---|
| FTMO 2-Step | $10k–$200k | 10%→5% | 5% | 10% static | 4 | 80→90% | $89–$1,080 |
| FTMO 1-Step | $10k–$200k | 10% | 3% | 10% EOD-trailing | 4 | 90% | $79–$999 |
| FundedNext Stellar 2-Step | $6k–$200k | 8%→5% | 5% | 10% static | 5 | up to 90–95% | ~$32–$549 |
| Funding Pips 2-Step | $5k–$200k | 8%→5% | 5% | 10% static | 3/phase | up to 100% | ~$36–$529 |
| The5ers High Stakes | $2.5k–$100k | 10%→5% | 5% | 10% static | 3 profitable | 80→100% | $39–$545 |
| E8 One (builder) | $5k–$500k | 6% (up to 21%) | 3% (configurable) | 4% trailing (configurable) | 0 | 80/90/100% | $48–$1,998 |

### Archetype B — size-row subscription/one-time grid (futures)
Account **sizes as rows**; columns:
`Profit Target · Trailing Drawdown · Daily Loss Limit · Max Contracts (minis / micros) · Price · Activation`.
Everything quoted in **dollars**, not percent.

Reference (Topstep, the exemplar — rules scale by size):

| Size | Target | Trailing Max Loss | Daily Loss | Contracts (mini / micro) |
|---|---|---|---|---|
| $50k | $3,000 | $2,000 | $1,000 | 5 / 50 |
| $100k | $6,000 | $3,000 | $2,000 | 10 / 100 |
| $150k | $9,000 | $4,500 | $3,000 | 15 / 150 |

Two novel grid patterns worth stealing:
- **E8's "rules-as-configurator"** — the trader picks drawdown / daily-loss / target / split and the
  **fee recomputes live**. This is the honest-by-design dream: the price *is* a function of the rules.
  We adopt a constrained version — programs are pre-defined, but the detail page shows the exact rule
  values driving the fee.
- **Topstep's two pricing paths** — "with activation fee, cheaper monthly" vs "no activation, dearer
  monthly". A clean way to present add-ons without dark patterns.

**Takeaway:** the objectives table *is* the product spec, and every firm mirrors the exact same numbers
inside the dashboard. Our `/programs` grid and `/rules` page are **generated from the rule-set data**
(Section 6.2 of the brief), so marketing can never contradict the engine.

---

## 2. How rules are communicated (transparency ladder)

Universal pattern: **(1) marketing objectives table → (2) Help Center, one article per rule →
(3) the same numbers rendered live as dashboard meters.**

Transparency leaders and the patterns we adopt:
- **FTMO** (the benchmark): each rule is its own card with a plain-language *dollar* example
  ("$10k account → $500 daily limit"); MetriX renders the identical numbers so marketing = enforcement.
- **FundedNext "Clarity Cards"**: each in-dashboard rule card shows definition + tooltip, live status
  vs threshold, the *contributing trades*, and a **consequence preview** — surfacing a potential breach
  *before* it happens. **We adopt this directly** as the objectives-checklist interaction.
- **Topstep**: worked day-by-day equity examples; frames the daily-loss stop as a *forced break, not a
  violation* — an honesty cue we mirror where a rule pauses rather than fails.

Anti-pattern observed: Apex's 4.0 transition left legacy + new rulesets coexisting → confusing. Our
**pinned-ruleset-per-account** architecture (rules frozen at purchase) makes this class of confusion
structurally impossible: a trader always sees exactly the rules their account was sold under.

---

## 3. Trader dashboard anatomy — a rule-compliance instrument cluster

The dashboard is **not** a generic portfolio view; it is an instrument cluster for one question:
"how close am I to passing, and how close am I to breaching?" Recurring widget vocabulary:

| Widget | What it shows | Priority |
|---|---|---|
| **Equity / balance curve** | account development, absolute + %, shaded drawdown periods | core |
| **Daily-loss meter** | proximity to daily limit, green→amber→red zones, "$X remaining" | core |
| **Trailing/max-drawdown meter** | current floor line + distance above it; ratchets with profit | core |
| **Objectives checklist** | target / min-days / drawdown as pass-fail ticks | core |
| **Profit-target progress bar** | accumulated closed profit vs $ goal | core |
| **Trading-day counter** | days with ≥1 trade (and "profitable day" where relevant) | core |
| **Consistency meter** | best-day % of total profit vs cap | conditional |
| Reset bank / payout tracker / rebill widgets | account-lifecycle actions | Topstep-style extras |

Exemplars:
- **FTMO "Account MetriX"** — interactive equity curve centrepiece; objectives as real-time progress;
  open-trades table; trading journal (MFE/MAE, SL/TP efficiency). "Mission control / early-warning."
- **MyFundedFutures** — emphasises **real-time equity** (mandatory for its 4% intraday trailing DD).
- **Apex** — cautionary: its member dashboard **updates nightly at midnight ET, not real-time**, and
  the trailing-stop field reads $0 on some connected platforms. A concrete reason our objectives
  metrics must be **live (≤1 Hz)** and internally consistent with the engine.

**Real-time vs batch update is a genuine UX differentiator.** We commit to live objective metrics
pushed over the private WS channel — the amber/red proximity warnings are worthless if stale.

---

## 4. Leaderboards, payout walls, certificates

Two philosophies: **aggregate trust stats** (FTMO "$650M+ paid", Topstep "$1.4B+ paid, 7,000+ paid
weekly") vs **competitive named leaderboards** (Alpha Capital: name + photo + profit + country flag).
Third-party blockchain payout verification (Payout Junction / Payout Verse) is now a standard trust
device; several firms lean on it heavily.

**Our stance (honesty principle #3, and the brief's banned-patterns list):**
- Leaderboards and stat bands are rendered **from the real database only**. In demo mode they show
  **seeded values visibly labelled "demo data"** — never a fabricated "$577M paid" vendor number.
- **Certificates** with a public share URL (FTMO-style `…/certificates/share/…`) are a strong,
  legitimate trust device — generated server-side per phase-pass and per payout. We build these.
- **No payout-proof wall of screenshots.** Fabricated or even *real-but-decontextualised* payout
  screenshots are the industry's most abused trust device. We show verifiable certificates and
  DB-derived aggregates instead.

---

## 5. Checkout & affiliate patterns

**Checkout is a short funnel:** select model → account size → (add-ons / platform) → **coupon field at
the order summary** → pay. Codes are one-per-order, non-stacking, non-retroactive. The crossed-out list
price is a *decorative anchor* almost everywhere — but stacking crossed-out prices with urgency is the
Apex tell we avoid.

- **Coupon field is first-class**: labelled "Coupon / promo code", placed at the order summary, shows
  the discounted total *before* payment. We keep it, quiet.
- **We do NOT** show countdown timers, "X people viewing", fake scarcity, or a permanent "85% OFF"
  banner. Discounts, if run, are honest and time-bounded by real campaign data.
- **Affiliate pages** universally pair a **tier table + earnings calculator + trust stats**. Typical
  commission 10–20% (up to 30%+), last-click attribution, cookie windows 14–90 days (FTMO 30 days).
  We build a tier table + an honest calculator (no inflated projections) + a link/QR generator.

**Provisioning-success screen:** the moment of delight — instantly show the provisioned account, its
pinned rules, credentials, and an "open terminal" button (mirrors the cTrader "Launch platform" and
Match-Trader/TradeLocker "credentials panel" patterns from the platform research).

---

## 6. The platform-connection UX (drives the dashboard "Platform access" panel)

Even though our sim venue is the internal Aurum terminal, the dashboard's account page must model the
industry's platform-handover UX, because the `PlatformAdapter` layer (brief §6.5) will later front
real platforms. Two families:

- **Forex/CFD white-label** — trader receives **login + password + server** (shapes differ):
  DXtrade (branded URL + username + temp password), cTrader (global **cTID** + 7-digit account +
  server, "Launch cTrader" deep-link), Match-Trader (login + a **separate trading password ≠ portal
  password** + server ID; dashboard "key" icon reveals credentials), TradeLocker (email + password +
  explicit **Server** field, e.g. `TL-Live-01`).
- **Futures two-layer** — a **backend** (Rithmic / Tradovate / TopstepX-ProjectX / dxFeed) plus a
  **front-end** (NinjaTrader / Quantower / R\|Trader / VolSys / web). One account, many front-ends. The
  connect screen models: firm-issued credentials *per backend*, a **system/gateway picker** (Rithmic),
  a **sim vs live** environment flag, and a compatible-front-end list.

**Our credentials panel** therefore has: platform name, environment (SIM/LIVE), the credential triple
with a **reveal control** and copy buttons (TradeLocker's copy-paste guidance re: O/0 and I/l is a real
usability note), and a primary "Open terminal / Launch platform" action. For the InternalEngine
adapter, "launch" opens our `/trade` terminal scoped to the eval account.

---

## 7. Visual register of the field (named observations)

All firms use **dark themes**; the accent colour is the primary brand identifier. Exact hex/typefaces
are **unverified** (every firm's site + Brandfetch 403-blocked automated sampling) — these are named
observations, not sampled values.

| Firm | Base | Accent | Register |
|---|---|---|---|
| FTMO | deep navy / near-black-blue | royal blue | **institutional benchmark** |
| Topstep | near-black | bright/lime green | professional, "serious platform" |
| MyFundedFutures | dark | bright green | professional-fintech, calm |
| FundedNext | lighter cosmic | jade green + indigo | clean modern fintech |
| Funding Pips | dark | periwinkle-purple | minimal dev-fintech |
| The5ers | deep navy | blue + white | professional fintech |
| **Alpha Capital** | black / charcoal | **orange / gold** | **institutional / premium** |
| E8 | near-black + gradients | vivid violet | tech-forward, most visual energy |
| Apex | black / navy | orange | **aggressive funnel (anti-pattern)** |

Type across the field: clean modern sans-serif (geometric/neutral grotesk), **large bold numeric
displays** for stat callouts, strong weight contrast between headline figures and labels.

**Key validation for our accent choice:** Alpha Capital uses **gold** and reads *institutional/premium*
— confirming gold-on-near-black sits at the professional end, not the gambling end. This lets Aurum
Funded keep the Aurum family's amber-gold signet without drifting toward Apex-orange promo energy,
provided we hold the discipline (single accent, functional-only red/green, no urgency).

---

## 8. CHOSEN DESIGN DIRECTION — Aurum Funded

### 8.1 Positioning of the visual identity
Aurum Funded is the **evaluation-and-funding sibling** of Aurum Markets. It must read as *the same
house* (shared near-black surface family, shared amber-gold signet, shared Inter/Roboto-Mono UI type)
while being unmistakably its **own product** — the difference is carried by **information architecture
and the signature element**, not by a different hue. This mirrors how FTMO's marketing site and its
MetriX dashboard share a language but serve different jobs.

### 8.2 Token plan (encoded to `tokens.css` in Phase 1)

**Surfaces — near-black, 4-step elevation (a touch cooler/deeper than the broker to differentiate the
sibling at a glance):**
- `--bg: #08090D` · `--surface: #0F1116` · `--surface-2: #161922` · `--border: #232733`
- `--text: #E7EAF0` · `--text-dim: #9AA3B2` · `--text-faint: #5C6675`

**Brand accent — amber-gold, the Aurum family signet (used sparingly: wordmark, primary CTA,
"on-track/passed" affirmative):**
- `--gold: #E6B450` · `--gold-strong: #F0C368` · `--gold-dim: #8A6E33`

**Semantic data — green/red reserved ONLY for profit/loss direction:**
- `--up: #2EBD85` · `--down: #F0616E` (+ 12%-alpha bg tokens)

**Order buttons (terminal) — blue-buy / red-sell, anti-clash with P&L green (carried from the broker):**
- `--buy: #2F74E0` · `--sell: #E24C57`

**Objectives / threshold palette (NEW — the prop-specific semantic layer):**
- `--target: #E6B450` (profit-target line — gold, "the goal")
- `--warn: #E6B450` → distinct **amber for the daily-loss zone**: `--daily: #E8A13C`
- `--floor: #F0616E` (max-drawdown / trailing floor line — danger red)
- Proximity states for meters: `ok` (dim) → `near` (amber `--daily`) → `breach` (red `--floor`).

**Radius ≤8px (>8px banned on containers): `--radius-sm:4px --radius:6px --radius-lg:8px`.**
**Spacing 4px base. Hairline borders, not shadow soup. Rows 30–36px, table type 12–13px.**

**Type (families from `next/font`, matching the Aurum family):**
- Display (marketing headlines only): **Fraunces** — `--font-display`.
- All UI: **Inter** — `--font-ui`.
- Focal numerals (every changeable number): **Roboto Mono**, `tabular-nums` — `--font-mono`.
- Numeric rule: tabular everywhere a number can change; explicit sign on P&L; fractional part one step
  smaller for prices; thousands separators.

### 8.3 THE SIGNATURE ELEMENT — the "Objectives Instrument"

Per the brief's strong candidate, and validated by the research (the objectives checklist + two loss
meters are the non-negotiable core of every credible dashboard): a single **instrument-grade chart**
that renders an account's entire rule state in one view. Built on the reused `lightweight-charts`
pipeline from the Aurum terminal (real data, driven imperatively — never React state per tick).

On one equity-curve canvas, layered:
1. the **equity/balance curve** (the account's life),
2. a **profit-target line** (gold `--target`) — "the goal", with the closed-balance progress toward it,
3. the **max-drawdown / trailing floor line** (red `--floor`) — for trailing programs it *ratchets
   visibly upward* with the watermark, and *locks* at the lock-point (Topstep: starting balance;
   Apex/MFFU: starting + $100) — the single most misunderstood mechanic in the industry, made legible,
4. **today's daily-loss line** (amber `--daily`) — resets at the program's day boundary, with a
   countdown to the next reset ("resets 17:00 ET in 4h 12m").

The distance between the equity curve and the two threshold lines *is* the trader's risk headroom,
shown continuously. This is the element nothing else in the market renders honestly in one instrument —
Apex hides the trailing floor (reads $0 on some platforms); we make it the hero.

A compact "gauge" variant (headroom bars) appears on the overview cards and in the terminal account bar
(amber as daily-loss approaches, red near the DD floor, flat-by-close countdown for futures programs).

### 8.4 Self-critique vs the generic default

*Generic default this must beat:* "shadcn dark dashboard + a violet accent + three KPI cards + a
default recharts area chart + a leaderboard of fake names." That is precisely the FundedNext/E8/Funding
Pips middle-register look, and the Apex funnel bolts urgency onto it.

How this direction beats it:
- **Accent discipline:** one signet (gold), not a violet gradient system. Green/red *only* for P/L.
  Validated professional (Alpha uses gold and reads premium).
- **The chart is the product, not decoration:** the Objectives Instrument shows the actual rule math
  (trailing floor ratchet + lock, daily reset), which the generic recharts area chart cannot. It reuses
  a real streaming pipeline, so numbers match the engine to the cent.
- **No banned patterns:** no fabricated payout wall, no countdown timers, no "X viewing", no urgency
  banners, no stacked crossed-out prices. Coupons quiet. Demo data labelled in-UI.
- **Honesty is visible:** the breach-evidence view (rule, threshold, observed value, equity snapshot,
  open positions, timestamp) is a designed surface, not an afterthought — the anti-MFF, anti-opaque
  guarantee made into UI.

Remaining risk to watch: gold-on-near-black is close to the Aurum Markets broker. Mitigation: the
cooler/deeper base, the distinct threshold palette (amber daily + red floor), and the entirely
different information architecture (objectives cluster vs order ticket) keep the sibling distinct. If at
STOP POINT the reviewer wants sharper separation, the cleanest lever is a **secondary accent** (a cool
slate-cyan `#4FB0C6` for "funded/active" states) layered under the gold signet — proposed, not adopted,
pending your call.

---

## 9. Sources

Consolidated from five research streams (full URL lists in each stream). Primary references:

**UI / pricing / dashboards:** ftmo.com/en/trading-objectives · ftmo.com/en/how-it-works ·
trader.ftmo.com/certificates · topstep.com/topstepx · help.topstep.com · apextraderfunding.com/help-center ·
myfundedfutures.com · fundednext.com · fundingpips.com/trading-objectives · the5ers.com ·
alphacapitalgroup.uk/leaderboard · e8markets.com · proptradingvibes.com · tradecovex.com ·
brokeranalysis.com · payoutjunction.com

**Platform-connection UX:** dx.trade/traders-faq · help.ctrader.com/ctrader-id · match-trader.com/prop-trading ·
help.fundednext.com (Match-Trader connect) · tradelocker.com/how-to/log-in · support.tradelocker.com ·
apextraderfunding.com/help-center/rithmic · prop.tradovate.com · prop.ninjatrader.com ·
topstep.com/topstepx · gateway.docs.projectx.com · volumetricatrading.com/en/futurespropfirm

**Reliability caveats:** exact fees/payout totals/Trustpilot counts are volatile promo-driven snapshots;
Apex 4.0 (2026-03-01), MFFU (Jul 2025), Topstep (2026) restructured, so legacy numbers still float in
older sources; exact hex/typefaces are named observations (403-blocked sampling), to be pixel-verified
from press kits at build time. None of these affect our chosen direction, which sets its own tokens.
