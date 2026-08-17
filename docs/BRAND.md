# BRAND.md — Aurum Funded

> Phase-0 research deliverable (3 of 3). Name, positioning, voice rules, and the **exact disclosure
> sentence set** for the footer and legal surfaces. All product copy in the four surfaces
> (marketing/checkout, dashboard, terminal, admin) must conform to the voice rules here. Sibling to the
> Aurum Markets broker; shares the house voice, differs in what it sells.

---

## 1. Name decision

**Chosen (recommended): `Aurum Funded`.**

Rationale:
- **Family tie.** *Aurum* = Latin for gold (Au). It sits directly alongside the founder's **Aurum
  Markets** broker as one house — same wordmark root, same amber-gold signet, instant credibility
  transfer. "Funded" states the category plainly (the word the whole industry uses: "funded trader",
  "get funded"), the way "Markets" states the broker's category.
- **Register.** Reads as a serious capital-markets brand, not a hype account. Research validation: the
  professional end of the field (FTMO, Topstep) uses plain, confident naming; the promo end leans on
  "cosmic/stellar/galactic" theming. "Aurum Funded" is deliberately plain and premium.
- **Room to grow.** Covers FX *and* futures programs without renaming (unlike "…FX" or "…Futures").

**Alternatives considered** (offered for STOP POINT, not recommended over Aurum Funded; decision is
**not blocking**):
- **Aurum Capital** — cleaner "we provide the capital" read, but collides with countless asset managers
  and blurs the not-a-broker/not-a-fund line the disclosures must keep sharp. *(Avoid — "Capital" invites
  the "is this a fund?" misread we specifically must not create.)*
- **Aurum Prop** — explicit, but "prop" is jargon and carries the sector's baggage.
- **Aurum Trader Funding / Aurum Evaluations** — descriptive but clunky.
- **Solidus** (Roman gold coin) / **Karat** — distinctive, but break the Aurum family tie.

Handle convention: `aurum-funded` (code), **Aurum Funded** (display), `AURUM FUNDED` only in the
wordmark. Where both products appear together: "Aurum Markets" (broker) · "Aurum Funded" (evaluations).

---

## 2. Positioning

**One-line positioning:**
> *Aurum Funded — a transparent-by-design funded-trader program. Prove your skill on a simulated
> account under rules you can read in full, and earn a real profit split — funded from our capital,
> paid to M-Pesa or crypto.*

**Three pillars every marketing page reinforces:**
1. **Transparent by design.** The rules are published in full, pinned to your account at purchase, and
   **can never change retroactively.** Every breach shows you the exact evidence. This is the direct
   answer to the industry's defining scandal (opaque/retroactive enforcement, surprise payout denials).
2. **Simulated trading, real payouts.** No ambiguity: accounts are simulated; payouts are real money
   from company funds. We say this plainly and everywhere — it is both the honest truth and the
   regulator-safe framing (CONSOB/FSMA/CNB research).
3. **Built for how you actually get paid.** Kenya-native funding and payout: **M-Pesa STK for fees,
   M-Pesa B2C for payouts**, with **USDT** as the global rail. Local first, global capable.

**Audience:** aspiring and experienced retail traders, global with a **Kenya/East-Africa core**;
skeptical of prop-firm scams (rightly), price-sensitive on fees, mobile-first on money movement. Trust
signals and honesty outweigh flash — the opposite of the Apex funnel.

---

## 3. Voice & tone rules (binding for all product copy)

**Register:** confident, plain, desk-professional. We sound like a competent trading operation that has
nothing to hide — never a hype account, never a countdown-timer funnel.

**Do:**
- **Sentence case** everywhere (headings, buttons, labels) — never Title Case or ALL CAPS (wordmark
  excepted).
- **Plain verbs that say what happens:** "Buy challenge", "Request payout", "View breach details",
  "Open terminal", "Link M-Pesa number".
- **Second person, active voice.** "You'll get a prompt on your phone to approve the fee."
- **Specific over vague:** "10% profit target, 5% daily loss, 10% max drawdown — all fixed for the life
  of your account", not "great conditions".
- **Numbers formatted consistently** (see DESIGN_NOTES): tabular, thousands separators, explicit sign on
  P&L, the program timezone named on every reset ("resets 17:00 ET").
- **Name the rule and the consequence where money/qualification is decided** — the honesty pillar as copy.
- Light, tasteful Kenyan localisation on the **funding flow only** (e.g. a "Weka pesa" secondary label);
  keep all legal/compliance copy in English.

**Don't (instant rework):**
- No hype or emoji: never "🚀", "guaranteed", "easy money", "risk-free", "get rich".
- **Never imply guaranteed profit, easy passing, or downplay how hard evaluations are.** Pass rates are
  low and we don't hide it. No "beat the market", "sure thing".
- **No urgency theatre:** no countdown timers, no "X people viewing", no fake scarcity, no permanent
  "90% OFF" banner, no stacked crossed-out prices. (These are the CONSOB-flagged "addiction mechanics"
  and the Apex tell.)
- **No fabricated trust:** no invented testimonials or AI faces, no fake payout screenshots, no
  fabricated payout totals. Any number on a marketing page is **rendered from the real database**;
  demo-mode seed values are **visibly labelled "demo data"**.
- No bonus-led or "designed to make you retry" framing. Don't bury the simulated-trading disclosure, the
  rules, or the risk of losing your fee.

**Button copy standard:** verb + object, sentence case. `Buy challenge` · `Request payout` ·
`View breach details` · `Open terminal` · `Link M-Pesa number` · `Reset account` · `Download certificate`.

**Empty/error states have voice too — helpful and specific:**
- "No accounts yet — buy a challenge to get your first simulated account and start trading."
- "Payout on hold: the name on your KYC didn't match your M-Pesa number. Upload a document in your
  registered name, or contact support."
- "Account breached — daily loss limit. See the exact figures and the trades involved in **breach
  details**."

---

## 4. Disclosure sentence set (EXACT wording — footer + legal surfaces)

This is the prop-firm equivalent of the broker's risk-warning band. Because our accounts are **simulated
throughout** (unlike the leveraged-CFD broker), the disclosure is about *simulation and the nature of
the reward*, not a "% of accounts lose money" statistic. Drafted from the disclosure stack legitimate
firms publish (OPERATIONS_NOTES §3.6); **marked for counsel review** before any real-money launch.

### 4.1 Persistent footer band (ships now, demo + production)
> **Simulated trading. Real payouts.** Aurum Funded accounts — both evaluation and funded — operate in a
> **simulated, non-executing environment. No real capital is traded at any stage.** Aurum Funded is
> **not a broker, exchange, investment adviser, or money manager**, and nothing here is investment
> advice. Evaluations are a paid skills-assessment service; **passing does not guarantee a payout**, and
> **fees are generally non-refundable**. Payouts are a **reward for simulated performance, paid from
> Aurum Funded's own funds** — you never own an account, capital, or "profits". **Trading is high risk
> and most participants do not pass or receive a payout.**

### 4.2 Demo-mode banner addition (ships now, while unlicensed / sandbox)
> ⚠️ **Demo platform.** This is a demonstration environment. Payments run in **sandbox**, market data is
> **simulated**, and all figures shown, including any leaderboard or payout totals, are **seeded demo
> data** unless labelled otherwise. No real money moves and no real payouts are made.

### 4.3 Simulated-performance disclaimer (in immediate proximity to any equity curve / results, per
CFTC Rule 4.41(b) template — **counsel to confirm applicability to our registration status**)
> *These results are based on simulated or hypothetical performance and have certain inherent
> limitations. Unlike an actual performance record, simulated results do not represent actual trading and
> may under- or over-compensate for factors such as lack of liquidity. No representation is being made
> that any account will or is likely to achieve profits or losses similar to those shown.*

### 4.4 Required legal placements (drafted as counsel-review templates in Phase 6, `/legal/*`)
- **Terms of purchase** (evaluation-service framing; one-time fee; account provisioning; independent-
  contractor status for funded traders).
- **Refund policy** (fee non-refundable except the defined windows; fee-refund-on-first-payout if we
  adopt it; no refund on rules-breach deactivation).
- **Simulated-trading & risk disclosure** (§4.1 expanded; pass-rate honesty).
- **Privacy policy** and **AML/KYC policy** (KYC at first payout; document set; name-match rule).
- **Rulebook** — the generated `RULEBOOK.md` / `/rules` page IS a binding disclosure (rules-as-data).

> **Honesty note (non-negotiable principle):** every marketing statistic (funded traders, total paid
> out, countries) is **rendered from the real database** and **never fabricated**. Until real data
> exists, demo values ship **labelled "demo data"**. The MFF case (OPERATIONS_NOTES §3.1) is described
> accurately if ever referenced — dismissed for regulator misconduct, **not** a merits vindication of
> the trade-against-your-customers model — and never as marketing.

---

## 5. Wordmark / identity direction (finalised in DESIGN_NOTES §8)

Amber-gold signet on a near-black base — the Aurum family mark, differentiated from the broker by a
cooler/deeper surface base and the prop-specific **Objectives Instrument** signature element. Gold on
near-black sits at the *institutional/premium* end of the field (validated by Alpha Capital's gold-on-
charcoal reading as premium, not gambling). Full token system and the signature element are specified in
`docs/DESIGN_NOTES.md`.

**One-house lockup** (where both products co-brand): `AURUM` shared, with product descriptors
`MARKETS` / `FUNDED` — same type, same gold, one family.
