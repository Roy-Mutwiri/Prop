'use client';
import * as React from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { AdminShell, AdminTable } from '@/components/admin/admin-shell';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Dialog, DialogContent } from '@/components/ui/dialog';
import { Field, Input } from '@/components/ui/input';
import { useToast } from '@/components/ui/toast';
import { adminApi, ApiError } from '@/lib/api';

interface Breach { id: string; ruleType: string; threshold: string; observedValue: string; occurredAt: string; evalAccount: { userId: string; program: { name: string } } }
interface Override { id: string; evalAccountId: string; reason: string; status: string; firstApproverId: string }

export default function AdminBreaches() {
  const qc = useQueryClient();
  const { toast } = useToast();
  const breaches = useQuery({ queryKey: ['admin-breaches'], queryFn: adminApi.breaches });
  const overrides = useQuery({ queryKey: ['admin-overrides'], queryFn: adminApi.overrides, refetchInterval: 4000 });
  const [dialog, setDialog] = React.useState<string | null>(null);
  const [reason, setReason] = React.useState('');

  const requestOverride = useMutation({
    mutationFn: (v: { id: string; reason: string }) => adminApi.requestOverride(v.id, v.reason),
    onSuccess: () => { toast({ title: 'Override requested — needs a second approver', tone: 'success' }); setDialog(null); setReason(''); qc.invalidateQueries({ queryKey: ['admin-overrides'] }); },
    onError: (e) => toast({ title: 'Failed', description: e instanceof ApiError ? e.message : '', tone: 'error' }),
  });
  const approveOverride = useMutation({
    mutationFn: (id: string) => adminApi.approveOverride(id),
    onSuccess: () => { toast({ title: 'Override approved — account reinstated', tone: 'success' }); qc.invalidateQueries({ queryKey: ['admin-overrides'] }); },
    onError: (e) => toast({ title: 'Failed', description: e instanceof ApiError ? e.message : '', tone: 'error' }),
  });

  const bRows = (breaches.data ?? []) as unknown as Breach[];
  const oRows = (overrides.data ?? []) as unknown as Override[];

  return (
    <AdminShell>
      <h1 className="mb-1 font-display text-2xl font-semibold text-text">Breach review</h1>
      <p className="mb-5 text-[13px] text-text-dim">Breach evidence is immutable. An override needs <b>two distinct approvers</b> and is fully audited.</p>

      <h2 className="mb-2 text-sm font-semibold text-text">Breaches</h2>
      <AdminTable head={['Rule', 'Threshold', 'Observed', 'Program', 'When', 'Override']}>
        {bRows.map((b) => (
          <tr key={b.id} className="border-b border-border last:border-0">
            <td className="px-3 py-2 font-mono text-text">{b.ruleType}</td>
            <td className="px-3 py-2 tabular-nums text-text-dim">{Number(b.threshold).toFixed(0)}</td>
            <td className="px-3 py-2 tabular-nums text-text-dim">{Number(b.observedValue).toFixed(0)}</td>
            <td className="px-3 py-2 text-text-faint">{b.evalAccount.program.name}</td>
            <td className="px-3 py-2 text-text-faint">{new Date(b.occurredAt).toLocaleDateString()}</td>
            <td className="px-3 py-2"><Button size="sm" variant="ghost" onClick={() => setDialog(b.id)}>Request override</Button></td>
          </tr>
        ))}
        {bRows.length === 0 && <tr><td colSpan={6} className="px-3 py-6 text-center text-text-faint">No breaches.</td></tr>}
      </AdminTable>

      <h2 className="mb-2 mt-8 text-sm font-semibold text-text">Pending overrides</h2>
      <AdminTable head={['Reason', 'First approver', 'Status', 'Second approval']}>
        {oRows.map((o) => (
          <tr key={o.id} className="border-b border-border last:border-0">
            <td className="px-3 py-2 text-text">{o.reason}</td>
            <td className="px-3 py-2 font-mono text-[11px] text-text-faint">{o.firstApproverId.slice(-6)}</td>
            <td className="px-3 py-2"><Badge tone={o.status === 'APPROVED' ? 'up' : 'warn'}>{o.status.toLowerCase()}</Badge></td>
            <td className="px-3 py-2">{o.status === 'PENDING' && <Button size="sm" onClick={() => approveOverride.mutate(o.id)}>Approve (2nd)</Button>}</td>
          </tr>
        ))}
        {oRows.length === 0 && <tr><td colSpan={4} className="px-3 py-6 text-center text-text-faint">No overrides.</td></tr>}
      </AdminTable>

      <Dialog open={!!dialog} onOpenChange={(open) => !open && setDialog(null)}>
        {dialog && (
          <DialogContent title="Request breach override" description="This starts a dual-approval flow; a second, different approver must confirm.">
            <Field label="Reason" htmlFor="reason"><Input id="reason" value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Why override this breach?" /></Field>
            <div className="mt-4 flex justify-end">
              <Button onClick={() => requestOverride.mutate({ id: dialog, reason })} disabled={reason.length < 3}>Request override</Button>
            </div>
          </DialogContent>
        )}
      </Dialog>
    </AdminShell>
  );
}
