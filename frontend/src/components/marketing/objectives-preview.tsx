/**
 * Static, illustrative teaser of the signature "Objectives Instrument" (DESIGN_NOTES §8.3). One chart
 * showing the equity curve against the three thresholds it lives between: profit target (gold),
 * trailing/max-drawdown floor (red), and today's daily-loss line (amber). The live, data-driven
 * version ships with the trader dashboard (Phase 3). Clearly labelled as an illustration.
 */
export function ObjectivesPreview() {
  // Illustrative geometry only — not real data.
  const equity = '0,120 40,116 80,124 120,100 160,108 200,84 240,92 280,64 320,72 360,48';
  return (
    <div className="rounded-lg border border-border bg-surface p-4">
      <div className="mb-3 flex items-center justify-between">
        <div className="text-[13px] font-semibold text-text">Objectives</div>
        <span className="rounded-sm border border-border px-2 py-0.5 text-[10px] uppercase tracking-wide text-text-faint">
          Illustration
        </span>
      </div>
      <svg viewBox="0 0 360 160" className="h-40 w-full" role="img" aria-label="Illustrative objectives chart">
        {/* profit target line (gold) */}
        <line x1="0" y1="36" x2="360" y2="36" stroke="var(--target)" strokeWidth="1.5" strokeDasharray="4 3" />
        {/* daily-loss line (amber) */}
        <line x1="0" y1="132" x2="360" y2="132" stroke="var(--daily)" strokeWidth="1.5" strokeDasharray="4 3" />
        {/* max-drawdown floor (red) */}
        <line x1="0" y1="150" x2="360" y2="150" stroke="var(--floor)" strokeWidth="1.5" />
        {/* equity curve */}
        <polyline points={equity} fill="none" stroke="var(--gold)" strokeWidth="2" />
      </svg>
      <div className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-[11px] text-text-dim">
        <Legend color="var(--target)" label="Profit target" />
        <Legend color="var(--daily)" label="Daily loss (resets 17:00 ET)" />
        <Legend color="var(--floor)" label="Max drawdown floor" />
      </div>
    </div>
  );
}

function Legend({ color, label }: { color: string; label: string }) {
  return (
    <span className="inline-flex items-center gap-1.5">
      <span className="inline-block h-2 w-2 rounded-sm" style={{ backgroundColor: color }} />
      {label}
    </span>
  );
}
