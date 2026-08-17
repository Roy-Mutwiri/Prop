'use client';
import Link from 'next/link';
import { useQuery } from '@tanstack/react-query';
import { AdminShell } from '@/components/admin/admin-shell';
import { Card, CardBody } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { adminApi } from '@/lib/api';
import { formatMoney } from '@/lib/format';

export default function AdminOverview() {
  const rev = useQuery({ queryKey: ['admin-revenue'], queryFn: adminApi.financeRevenue });
  const r = rev.data;
  return (
    <AdminShell>
      <h1 className="mb-5 font-display text-2xl font-semibold text-text">Backoffice</h1>
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Stat label="Challenge fees" value={r ? formatMoney(r.fees) : '—'} />
        <Stat label="Payouts paid" value={r ? formatMoney(r.payoutsPaid) : '—'} />
        <Stat label="Affiliate commissions" value={r ? formatMoney(r.commissions) : '—'} />
        <Stat label="Net" value={r ? formatMoney(r.net) : '—'} tone={r && r.net >= 0 ? 'up' : 'down'} />
      </div>
      {r && (
        <div className="mt-4">
          <Badge tone={r.invariant.balanced ? 'up' : 'down'}>Ledger {r.invariant.balanced ? 'balanced' : 'IMBALANCED'} · Σdebits {r.invariant.debits} / Σcredits {r.invariant.credits}</Badge>
        </div>
      )}
      <div className="mt-8 grid gap-3 sm:grid-cols-2 lg:grid-cols-3 text-[13px]">
        {[['/admin/payouts', 'Payout queue'], ['/admin/kyc', 'KYC review'], ['/admin/breaches', 'Breach review'], ['/admin/fraud', 'Fraud desk'], ['/admin/finance', 'Finance / ledger'], ['/admin/evaluations', 'Evaluations'], ['/admin/audit', 'Audit log']].map(([href, label]) => (
          <Link key={href} href={href}><Card className="transition-colors hover:border-gold-dim"><CardBody className="text-text">{label}</CardBody></Card></Link>
        ))}
      </div>
    </AdminShell>
  );
}

function Stat({ label, value, tone }: { label: string; value: string; tone?: 'up' | 'down' }) {
  return (
    <div className="rounded-lg border border-border bg-surface p-4">
      <div className={`font-mono text-xl font-semibold tabular-nums ${tone === 'up' ? 'text-up' : tone === 'down' ? 'text-down' : 'text-text'}`}>{value}</div>
      <div className="mt-1 text-[12px] text-text-dim">{label}</div>
    </div>
  );
}
