'use client';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { AdminShell, AdminTable } from '@/components/admin/admin-shell';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { useToast } from '@/components/ui/toast';
import { adminApi, ApiError } from '@/lib/api';

interface Signal { id: string; kind: string; score: number; status: string; evidence: { note?: string } & Record<string, unknown>; createdAt: string }

export default function AdminFraud() {
  const qc = useQueryClient();
  const { toast } = useToast();
  const list = useQuery({ queryKey: ['admin-fraud'], queryFn: adminApi.fraud, refetchInterval: 5000 });
  const scan = useMutation({ mutationFn: adminApi.fraudScan, onSuccess: (r) => { toast({ title: `Scan: ${r.created} new`, tone: 'success' }); qc.invalidateQueries({ queryKey: ['admin-fraud'] }); } });
  const review = useMutation({
    mutationFn: (v: { id: string; decision: 'DISMISSED' | 'ACTIONED' }) => adminApi.fraudReview(v.id, v.decision),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ['admin-fraud'] }); },
    onError: (e) => toast({ title: 'Failed', description: e instanceof ApiError ? e.message : '', tone: 'error' }),
  });
  const rows = (list.data ?? []) as unknown as Signal[];

  return (
    <AdminShell>
      <div className="mb-5 flex items-center justify-between">
        <h1 className="font-display text-2xl font-semibold text-text">Fraud desk</h1>
        <Button size="sm" variant="secondary" onClick={() => scan.mutate()} disabled={scan.isPending}>{scan.isPending ? 'Scanning…' : 'Run scan'}</Button>
      </div>
      <p className="mb-4 text-[13px] text-text-dim">Signals score into this queue — enforcement is always a human decision, audited. Never an auto-ban.</p>
      <AdminTable head={['Kind', 'Score', 'Evidence', 'Status', 'Decision']}>
        {rows.map((s) => (
          <tr key={s.id} className="border-b border-border align-top last:border-0">
            <td className="px-3 py-2 font-mono text-text">{s.kind}</td>
            <td className="px-3 py-2 tabular-nums text-text-dim">{s.score}</td>
            <td className="px-3 py-2 text-text-faint">{s.evidence.note ?? JSON.stringify(s.evidence)}</td>
            <td className="px-3 py-2"><Badge tone={s.status === 'OPEN' ? 'warn' : s.status === 'ACTIONED' ? 'down' : 'neutral'}>{s.status.toLowerCase()}</Badge></td>
            <td className="px-3 py-2">
              {s.status === 'OPEN' && (
                <div className="flex gap-1">
                  <Button size="sm" variant="ghost" onClick={() => review.mutate({ id: s.id, decision: 'DISMISSED' })}>Dismiss</Button>
                  <Button size="sm" variant="danger" onClick={() => review.mutate({ id: s.id, decision: 'ACTIONED' })}>Action</Button>
                </div>
              )}
            </td>
          </tr>
        ))}
        {rows.length === 0 && <tr><td colSpan={5} className="px-3 py-6 text-center text-text-faint">No signals.</td></tr>}
      </AdminTable>
    </AdminShell>
  );
}
