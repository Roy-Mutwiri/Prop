/**
 * Persistent disclosure band for every marketing footer. Exact wording from docs/BRAND.md §4.1
 * (production footer) + §4.2 (demo-mode banner). Prop-firm framing: simulated trading, real payouts,
 * not a broker, fees non-refundable, most participants don't pass. Marked for counsel review.
 */
export function RiskWarningBar() {
  return (
    <div className="border-t border-border bg-surface px-4 py-3 text-[12px] leading-relaxed text-text-dim">
      <div className="mx-auto max-w-6xl space-y-2">
        <p>
          <strong className="text-text">Simulated trading. Real payouts.</strong> Aurum Funded accounts — both
          evaluation and funded — operate in a simulated, non-executing environment. No real capital is traded at any
          stage. Aurum Funded is not a broker, exchange, investment adviser, or money manager, and nothing here is
          investment advice. Evaluations are a paid skills-assessment service; passing does not guarantee a payout, and
          fees are generally non-refundable. Payouts are a reward for simulated performance, paid from Aurum Funded&rsquo;s
          own funds — you never own an account, capital, or &ldquo;profits&rdquo;. Trading is high risk and most
          participants do not pass or receive a payout.
        </p>
        <p className="text-text-faint">
          <strong className="text-warn">Demo platform.</strong> This is a demonstration environment. Payments run in
          sandbox, market data is simulated, and all figures shown — including any leaderboard or payout totals — are
          seeded demo data unless labelled otherwise. No real money moves and no real payouts are made.
        </p>
      </div>
    </div>
  );
}
