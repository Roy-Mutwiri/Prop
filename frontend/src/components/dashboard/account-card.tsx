'use client';
import Link from 'next/link';
import { ArrowRight } from 'lucide-react';
import type { EvalAccountSummary } from '@/lib/api';
import { formatMoney } from '@/lib/format';
import { Badge } from '@/components/ui/badge';

const STATUS_TONE: Record<string, 'neutral' | 'gold' | 'up' | 'down' | 'info' | 'warn'> = {
  ACTIVE: 'gold',
  FUNDED_ACTIVE: 'up',
  PAYOUT_REQUESTED: 'info',
  BREACHED: 'down',
  EXPIRED: 'neutral',
  PHASE_PASSED: 'info',
};

const STATUS_LABEL: Record<string, string> = {
  ACTIVE: 'In evaluation',
  FUNDED_ACTIVE: 'Funded',
  PAYOUT_REQUESTED: 'Payout requested',
  BREACHED: 'Breached',
  EXPIRED: 'Expired',
  PHASE_PASSED: 'Phase passed',
};

export function AccountCard({ a }: { a: EvalAccountSummary }) {
  const net = a.equity - a.program.accountSize;
  return (
    <Link href={`/dash/accounts/${a.id}`}>
      <div className="flex h-full flex-col rounded-lg border border-border bg-surface p-5 transition-colors hover:border-gold-dim">
        <div className="flex items-center justify-between">
          <Badge tone={a.program.assetClass === 'FUTURES' ? 'info' : 'gold'}>{a.program.assetClass}</Badge>
          <Badge tone={STATUS_TONE[a.status] ?? 'neutral'}>{STATUS_LABEL[a.status] ?? a.status}</Badge>
        </div>
        <div className="mt-3 font-mono text-2xl font-semibold tabular-nums text-text">{formatMoney(a.equity, a.program.currency, 0)}</div>
        <div className="text-[13px] text-text-dim">
          {a.program.name} · <span className={net >= 0 ? 'text-up' : 'text-down'}>{net >= 0 ? '+' : '−'}{formatMoney(Math.abs(net), a.program.currency, 0)}</span>
        </div>

        {a.objectives && (
          <dl className="mt-4 space-y-1.5 text-[12px]">
            {a.objectives.target && <Row label="Profit target" value={`${formatMoney(a.objectives.target.observed, a.program.currency, 0)} / ${formatMoney(a.objectives.target.threshold, a.program.currency, 0)}`} />}
            {a.objectives.dailyLoss && <Row label="Daily loss left" value={formatMoney(a.objectives.dailyLoss.remaining, a.program.currency, 0)} tone={a.objectives.dailyLoss.remaining < a.objectives.dailyLoss.threshold * 0.3 ? 'warn' : undefined} />}
            {a.objectives.drawdown && <Row label="Drawdown headroom" value={formatMoney(a.objectives.drawdown.remaining, a.program.currency, 0)} />}
            {a.objectives.payout && <Row label="Payout eligible" value={formatMoney(a.objectives.payout.payable, a.program.currency)} tone="up" />}
          </dl>
        )}

        {a.status === 'BREACHED' && <div className="mt-4 rounded border border-down/40 bg-down-bg px-3 py-2 text-[12px] text-down">Breached — see the evidence record.</div>}
        {a.objectives?.canPass && a.status === 'ACTIVE' && <div className="mt-4 rounded border border-ok/40 bg-up-bg px-3 py-2 text-[12px] text-ok">Objectives met — ready to advance.</div>}

        <div className="mt-auto flex items-center justify-end pt-4 text-[12px] text-gold">
          View objectives <ArrowRight size={14} className="ml-1" />
        </div>
      </div>
    </Link>
  );
}

function Row({ label, value, tone }: { label: string; value: string; tone?: 'warn' | 'up' }) {
  return (
    <div className="flex items-center justify-between">
      <dt className="text-text-dim">{label}</dt>
      <dd className={`font-mono tabular-nums ${tone === 'warn' ? 'text-warn' : tone === 'up' ? 'text-up' : 'text-text'}`}>{value}</dd>
    </div>
  );
}
