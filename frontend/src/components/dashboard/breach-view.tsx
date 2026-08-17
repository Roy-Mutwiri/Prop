'use client';
import { ShieldX } from 'lucide-react';
import type { BreachEvidence } from '@/lib/api';
import { formatMoney } from '@/lib/format';

const RULE_LABEL: Record<string, string> = {
  max_daily_loss: 'Max daily loss',
  static_max_drawdown: 'Max drawdown (static)',
  trailing_max_drawdown: 'Max drawdown (trailing)',
  position_limit: 'Position limit',
};

/**
 * The anti-opaque guarantee, made visible: the full immutable evidence record for a breach — the exact
 * rule, threshold, observed value, equity, open positions, and time. Nothing hidden, nothing editable.
 */
export function BreachView({ breach, currency }: { breach: BreachEvidence; currency: string }) {
  const positions = Array.isArray(breach.openPositions) ? breach.openPositions : [];
  return (
    <div className="rounded-lg border border-down/40 bg-down-bg">
      <div className="flex items-center gap-2 border-b border-down/30 px-4 py-2.5 text-[13px] font-semibold text-down">
        <ShieldX size={16} /> Account breached — {RULE_LABEL[breach.ruleType] ?? breach.ruleType}
      </div>
      <div className="space-y-3 p-4">
        <p className="text-[13px] leading-relaxed text-text-dim">
          {String((breach.evidence as { note?: string }).note ?? 'This account breached a rule limit.')} This evidence
          record is permanent and cannot be edited or deleted — the rules were fixed when you bought this account.
        </p>
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          <Fact label="Rule" value={RULE_LABEL[breach.ruleType] ?? breach.ruleType} />
          <Fact label="Threshold" value={formatMoney(breach.threshold, currency, 0)} />
          <Fact label="Observed" value={formatMoney(breach.observedValue, currency, 0)} />
          <Fact label="Equity at breach" value={formatMoney(breach.equitySnapshot, currency)} />
          {typeof (breach.evidence as { floor?: number }).floor === 'number' && (
            <Fact label="Floor" value={formatMoney((breach.evidence as { floor: number }).floor, currency)} />
          )}
          <Fact label="When" value={new Date(breach.occurredAt).toLocaleString()} />
        </div>
        <div>
          <div className="mb-1 text-[11px] uppercase tracking-wide text-text-faint">Open positions at breach</div>
          {positions.length === 0 ? (
            <div className="text-[12px] text-text-faint">None</div>
          ) : (
            <div className="space-y-1 font-mono text-[12px] text-text-dim">
              {positions.map((p, i) => (
                <div key={i}>{JSON.stringify(p)}</div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

function Fact({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <div className="text-[11px] uppercase tracking-wide text-text-faint">{label}</div>
      <div className="font-mono text-[13px] tabular-nums text-text">{value}</div>
    </div>
  );
}
