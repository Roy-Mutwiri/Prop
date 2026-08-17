'use client';
import { useQuery } from '@tanstack/react-query';
import { AdminShell, AdminTable } from '@/components/admin/admin-shell';
import { Badge } from '@/components/ui/badge';
import { adminApi } from '@/lib/api';
import { formatMoney } from '@/lib/format';

interface Entry { id: string; description: string; reference: string | null; createdAt: string; lines: { debit: string; credit: string; account: { code: string } }[] }

export default function AdminFinance() {
  const accounts = useQuery({ queryKey: ['admin-accounts'], queryFn: adminApi.financeAccounts });
  const entries = useQuery({ queryKey: ['admin-entries'], queryFn: adminApi.financeEntries });
  const rev = useQuery({ queryKey: ['admin-revenue'], queryFn: adminApi.financeRevenue });
  const rows = (entries.data ?? []) as unknown as Entry[];

  return (
    <AdminShell>
      <h1 className="mb-5 font-display text-2xl font-semibold text-text">Finance</h1>

      {rev.data && (
        <div className="mb-6"><Badge tone={rev.data.invariant.balanced ? 'up' : 'down'}>Ledger {rev.data.invariant.balanced ? 'balanced' : 'IMBALANCED'} (nightly invariant)</Badge></div>
      )}

      <h2 className="mb-2 text-sm font-semibold text-text">Account balances</h2>
      <AdminTable head={['Code', 'Kind', 'Balance (credit − debit)']}>
        {(accounts.data ?? []).map((a) => (
          <tr key={a.code} className="border-b border-border last:border-0">
            <td className="px-3 py-2 font-mono text-text">{a.code}</td>
            <td className="px-3 py-2 text-text-faint">{a.kind}</td>
            <td className="px-3 py-2 text-right font-mono tabular-nums text-text">{formatMoney(a.balance)}</td>
          </tr>
        ))}
      </AdminTable>

      <h2 className="mb-2 mt-8 text-sm font-semibold text-text">Recent journal entries</h2>
      <AdminTable head={['When', 'Description', 'Reference', 'Lines']}>
        {rows.map((e) => (
          <tr key={e.id} className="border-b border-border align-top last:border-0">
            <td className="px-3 py-2 text-text-faint">{new Date(e.createdAt).toLocaleString()}</td>
            <td className="px-3 py-2 text-text">{e.description}</td>
            <td className="px-3 py-2 font-mono text-[11px] text-text-faint">{e.reference ?? '—'}</td>
            <td className="px-3 py-2">
              {e.lines.map((l, i) => (
                <div key={i} className="font-mono text-[11px] text-text-dim">
                  {l.account.code} {Number(l.debit) > 0 ? `DR ${Number(l.debit).toFixed(2)}` : `CR ${Number(l.credit).toFixed(2)}`}
                </div>
              ))}
            </td>
          </tr>
        ))}
      </AdminTable>
    </AdminShell>
  );
}
