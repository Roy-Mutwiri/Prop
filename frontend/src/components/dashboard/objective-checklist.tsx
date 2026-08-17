'use client';
import { Check, AlertTriangle, X, Circle } from 'lucide-react';
import type { AccountObjectives, RuleResult } from '@/lib/api';
import { formatMoney } from '@/lib/format';

/** Live objective checklist — each rule's exact numbers, with the honest remainder where relevant. */
export function ObjectiveChecklist({ o }: { o: AccountObjectives }) {
  const cur = o.program.currency;
  const rows = o.results.filter((r) => r.kind !== 'news' && r.kind !== 'weekend' && r.kind !== 'flat_by_close' && r.kind !== 'inactivity');
  const info = o.results.filter((r) => r.kind === 'news' || r.kind === 'weekend' || r.kind === 'flat_by_close' || r.kind === 'inactivity');

  return (
    <div className="rounded-lg border border-border bg-surface">
      <div className="border-b border-border px-4 py-2.5 text-[13px] font-semibold text-text">Objectives</div>
      <div className="divide-y divide-border">
        {rows.map((r) => (
          <Row key={r.key} r={r} cur={cur} tradedDays={o.tradedDays} />
        ))}
      </div>
      {info.length > 0 && (
        <div className="border-t border-border px-4 py-3 text-[12px] text-text-faint">
          {info.map((r) => (
            <div key={r.key} className="flex items-center gap-1.5">
              <Circle size={5} className="fill-current" /> {r.detail ?? r.label}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

function Row({ r, cur, tradedDays }: { r: RuleResult; cur: string; tradedDays: number }) {
  const icon = r.breached ? (
    <X size={15} className="text-danger" />
  ) : r.satisfied === true ? (
    <Check size={15} className="text-ok" />
  ) : r.satisfied === false ? (
    <AlertTriangle size={15} className="text-warn" />
  ) : (
    <Circle size={13} className="text-text-faint" />
  );

  return (
    <div className="flex items-start justify-between gap-4 px-4 py-3">
      <div className="flex items-start gap-2.5">
        <span className="mt-0.5">{icon}</span>
        <div>
          <div className="text-[13px] text-text">{r.label}</div>
          <div className="text-[12px] text-text-faint">{describe(r, cur, tradedDays)}</div>
          {r.detail && r.satisfied === false && <div className="mt-0.5 text-[12px] text-warn">{r.detail}</div>}
        </div>
      </div>
      <Meter r={r} />
    </div>
  );
}

function describe(r: RuleResult, cur: string, tradedDays: number): string {
  switch (r.kind) {
    case 'target':
      return `${formatMoney(r.observed, cur, 0)} of ${formatMoney(r.threshold, cur, 0)} profit — ${formatMoney(r.remaining, cur, 0)} to go`;
    case 'daily_loss':
      return `${formatMoney(r.observed, cur, 0)} used of ${formatMoney(r.threshold, cur, 0)} — ${formatMoney(r.remaining, cur, 0)} remaining`;
    case 'max_drawdown':
      return `floor ${formatMoney(r.floor ?? 0, cur, 0)}${r.locked ? ' (locked)' : ''} — ${formatMoney(r.remaining, cur, 0)} of headroom`;
    case 'min_days':
      return `${r.observed} of ${r.threshold} day${r.threshold === 1 ? '' : 's'} (${tradedDays} traded)`;
    case 'consistency':
      return `best day ${r.observed}% of total (cap ${r.threshold}%)`;
    case 'position_limit':
      return `${r.observed} of ${r.threshold} max`;
    default:
      return '';
  }
}

/** A slim proximity meter for the loss rules (amber as you approach, red at breach). */
function Meter({ r }: { r: RuleResult }) {
  if (r.kind !== 'daily_loss' && r.kind !== 'max_drawdown' && r.kind !== 'target') return null;
  let pct: number;
  let color: string;
  if (r.kind === 'target') {
    pct = r.threshold > 0 ? Math.min(100, (r.observed / r.threshold) * 100) : 0;
    color = 'var(--target)';
  } else {
    // used / limit (for daily) or drawdown used / trail — approximate from observed vs threshold
    pct = r.threshold > 0 ? Math.min(100, (r.observed / r.threshold) * 100) : 0;
    color = r.breached ? 'var(--floor)' : pct > 70 ? 'var(--daily)' : 'var(--text-faint)';
  }
  return (
    <div className="mt-1 w-24 shrink-0">
      <div className="h-1.5 w-full overflow-hidden rounded-sm bg-surface-2">
        <div className="h-full rounded-sm" style={{ width: `${pct}%`, backgroundColor: color }} />
      </div>
    </div>
  );
}
