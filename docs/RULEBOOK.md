# Aurum Funded — Rulebook

> **Generated from rule data — do not edit by hand.** Every program below is rendered directly
> from its published, versioned rule-set (`RuleSet.rulesJson`). The same generator powers the
> `/rules` page, so this rulebook and the platform can never disagree. Rules are pinned to your
> account at purchase and can never change retroactively (honest-by-design principle #2).

_Regenerate with `npm run rulebook`._

---
## FX Challenge — 2 Step, $100k

**FX** · account size $100,000 · fee $540.00 · profit split 80% · day boundary Europe/Berlin · ruleset v1 (`e746b88da320…`)

### Phase 1

| Objective | Value | Notes |
|---|---|---|
| Profit target | 10% ($10,000) | Reached on CLOSED balance — floating profit never passes a phase. |
| Max daily loss | 5% ($5,000) | Resets at the day boundary (Europe/Berlin); anchored to the day-start balance. Checked on live equity. |
| Max drawdown (static) | 10% ($10,000) | A fixed floor below the initial balance — it never moves. |
| Minimum trading days | 4 day(s) | A trading day is any day with at least one trade. |
| Weekend holding | Allowed |  |
| News restriction | No new trades 2m before / 2m after high-impact news | Trades in the window are flagged for review. |
| Inactivity | Account expires after 30 days without a trade |  |

### Phase 2

| Objective | Value | Notes |
|---|---|---|
| Profit target | 5% ($5,000) | Reached on CLOSED balance — floating profit never passes a phase. |
| Max daily loss | 5% ($5,000) | Resets at the day boundary (Europe/Berlin); anchored to the day-start balance. Checked on live equity. |
| Max drawdown (static) | 10% ($10,000) | A fixed floor below the initial balance — it never moves. |
| Minimum trading days | 4 day(s) | A trading day is any day with at least one trade. |
| Weekend holding | Allowed |  |
| News restriction | No new trades 2m before / 2m after high-impact news | Trades in the window are flagged for review. |
| Inactivity | Account expires after 30 days without a trade |  |

### Funded account

| Rule | Value | Notes |
|---|---|---|
| Max daily loss | 5% ($5,000) | Resets at the day boundary (Europe/Berlin); anchored to the day-start balance. Checked on live equity. |
| Max drawdown (static) | 10% ($10,000) | A fixed floor below the initial balance — it never moves. |

---

## FX Challenge — 1 Step, $50k

**FX** · account size $50,000 · fee $345.00 · profit split 90% · day boundary Europe/Berlin · ruleset v1 (`7ea48ad726f7…`)

### Evaluation

| Objective | Value | Notes |
|---|---|---|
| Profit target | 10% ($5,000) | Reached on CLOSED balance — floating profit never passes a phase. |
| Max daily loss | 3% ($1,500) | Resets at the day boundary (Europe/Berlin); anchored to the day-start balance. Checked on live equity. |
| Max drawdown (trailing, end-of-day) | 10% ($5,000) | The floor trails your end-of-day balance upward. |
| Minimum trading days | 4 day(s) | A trading day is any day with at least one trade. |
| Weekend holding | Allowed |  |
| News restriction | No new trades 2m before / 2m after high-impact news | Trades in the window are flagged for review. |
| Inactivity | Account expires after 30 days without a trade |  |

### Funded account

| Rule | Value | Notes |
|---|---|---|
| Max daily loss | 3% ($1,500) | Resets at the day boundary (Europe/Berlin); anchored to the day-start balance. Checked on live equity. |
| Max drawdown (trailing, end-of-day) | 10% ($5,000) | The floor trails your end-of-day balance upward. |

---

## Futures Evaluation — $50k

**FUTURES** · account size $50,000 · fee $49.00 · profit split 90% · day boundary America/New_York · ruleset v1 (`cbf7ee53198c…`)

### Combine

| Objective | Value | Notes |
|---|---|---|
| Profit target | $3,000 | Reached on CLOSED balance — floating profit never passes a phase. |
| Max daily loss | $1,000 | Resets at the day boundary (America/New_York); anchored to the session-start balance. Checked on live equity. |
| Max drawdown (trailing, end-of-day) | $2,000 | The floor trails your end-of-day balance upward. Locks once it reaches the starting balance. |
| Minimum trading days | 2 day(s) | A trading day is any day with at least one trade. |
| Position limit | 5 contracts (micros count 1/10) |  |
| Flat by close | Close all positions by 16:10 America/New_York |  |
| Inactivity | Account expires after 30 days without a trade |  |

### Funded account

| Rule | Value | Notes |
|---|---|---|
| Max daily loss | $1,000 | Resets at the day boundary (America/New_York); anchored to the session-start balance. Checked on live equity. |
| Max drawdown (trailing, end-of-day) | $2,000 | The floor trails your end-of-day balance upward. Locks once it reaches the starting balance. |
| Consistency | Best day ≤ 40% of total profit | Checked at pass/payout time. We show the exact extra profit you need on other days. |

---

## Futures Evaluation — $150k (intraday trailing)

**FUTURES** · account size $150,000 · fee $199.00 · profit split 90% · day boundary America/New_York · ruleset v1 (`6bd02dcc09a9…`)

### Combine

| Objective | Value | Notes |
|---|---|---|
| Profit target | $9,000 | Reached on CLOSED balance — floating profit never passes a phase. |
| Max daily loss | $3,000 | Resets at the day boundary (America/New_York); anchored to the session-start balance. Checked on live equity. |
| Max drawdown (trailing, intraday) | $4,500 | The floor trails your intraday equity peak upward. Locks once it reaches the starting balance + $100. |
| Minimum trading days | 1 day(s) | A trading day is any day with at least one trade. |
| Position limit | 15 contracts (micros count 1/10) |  |
| Flat by close | Close all positions by 16:10 America/New_York |  |
| Inactivity | Account expires after 30 days without a trade |  |

### Funded account

| Rule | Value | Notes |
|---|---|---|
| Max drawdown (trailing, intraday) | $4,500 | The floor trails your intraday equity peak upward. Locks once it reaches the starting balance + $100. |
| Consistency | Best day ≤ 40% of total profit | Checked at pass/payout time. We show the exact extra profit you need on other days. |
