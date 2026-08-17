'use client';
import * as React from 'react';
import { useQuery } from '@tanstack/react-query';
import { AdminShell, AdminTable } from '@/components/admin/admin-shell';
import { Input } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';
import { adminApi } from '@/lib/api';

interface EvalRow { id: string; status: string; phaseIndex: number; user: { email: string }; program: { slug: string; name: string } }

export default function AdminEvaluations() {
  const [q, setQ] = React.useState('');
  const list = useQuery({ queryKey: ['admin-evals', q], queryFn: () => adminApi.evaluations(q || undefined) });
  const rows = (list.data ?? []) as unknown as EvalRow[];
  return (
    <AdminShell>
      <h1 className="mb-5 font-display text-2xl font-semibold text-text">Evaluations</h1>
      <div className="mb-4 max-w-sm">
        <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search by email, program, or id…" />
      </div>
      <AdminTable head={['Trader', 'Program', 'Phase', 'Status', 'Account']}>
        {rows.map((a) => (
          <tr key={a.id} className="border-b border-border last:border-0">
            <td className="px-3 py-2 text-text">{a.user.email}</td>
            <td className="px-3 py-2 text-text-dim">{a.program.name}</td>
            <td className="px-3 py-2 tabular-nums text-text-faint">{a.phaseIndex + 1}</td>
            <td className="px-3 py-2"><Badge tone={a.status === 'BREACHED' ? 'down' : a.status === 'FUNDED_ACTIVE' ? 'up' : 'info'}>{a.status.replace(/_/g, ' ').toLowerCase()}</Badge></td>
            <td className="px-3 py-2 font-mono text-[11px] text-text-faint">{a.id.slice(-8)}</td>
          </tr>
        ))}
        {rows.length === 0 && <tr><td colSpan={5} className="px-3 py-6 text-center text-text-faint">No matches.</td></tr>}
      </AdminTable>
    </AdminShell>
  );
}
