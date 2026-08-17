'use client';
import * as React from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { AdminShell, AdminTable } from '@/components/admin/admin-shell';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Dialog, DialogContent } from '@/components/ui/dialog';
import { useToast } from '@/components/ui/toast';
import { adminApi, ApiError } from '@/lib/api';
import { formatMoney } from '@/lib/format';

interface PayoutRow {
  id: string;
  status: string;
  payableMinor: number;
  currency: string;
  preparedBy: string | null;
  approvedBy: string | null;
  destination: string | null;
  user: { email: string };
  evalAccount: { program: { name: string } };
}

/** Custom hook: an admin action mutation that toasts + refreshes the queue. */
function useAdminAction(label: string) {
  const qc = useQueryClient();
  const { toast } = useToast();
  return useMutation({
    mutationFn: (fn: () => Promise<unknown>) => fn(),
    onSuccess: () => { toast({ title: `${label} ✓`, tone: 'success' }); qc.invalidateQueries({ queryKey: ['admin-payouts'] }); },
    onError: (e) => toast({ title: `${label} failed`, description: e instanceof ApiError ? e.message : '', tone: 'error' }),
  });
}

export default function AdminPayoutsPage() {
  const queue = useQuery({ queryKey: ['admin-payouts'], queryFn: adminApi.payoutQueue, refetchInterval: 3000 });
  const [preview, setPreview] = React.useState<{ description: string; lines: { code: string; debit?: string; credit?: string }[] } | null>(null);
  const rows = (queue.data ?? []) as unknown as PayoutRow[];

  return (
    <AdminShell>
      <h1 className="mb-1 font-display text-2xl font-semibold text-text">Payout queue</h1>
      <p className="mb-5 text-[13px] text-text-dim">Maker-checker: payments <b>prepares</b>, compliance <b>approves</b> (must be a different person), then payments <b>executes</b> the rail.</p>
      <AdminTable head={['Trader', 'Program', 'Payable', 'Status', 'Maker / Checker', 'Actions']}>
        {rows.map((p) => (
          <Row key={p.id} p={p} onPreview={async () => setPreview(await adminApi.payoutPreview(p.id))} />
        ))}
        {rows.length === 0 && <tr><td colSpan={6} className="px-3 py-6 text-center text-text-faint">No payouts.</td></tr>}
      </AdminTable>

      <Dialog open={!!preview} onOpenChange={(o) => !o && setPreview(null)}>
        {preview && (
          <DialogContent title="Journal entry preview" description="These balanced lines post when compliance approves.">
            <div className="rounded border border-border">
              <table className="w-full text-[12px]">
                <thead><tr className="border-b border-border text-left text-text-faint"><th className="px-3 py-1.5">Account</th><th className="px-3 py-1.5 text-right">Debit</th><th className="px-3 py-1.5 text-right">Credit</th></tr></thead>
                <tbody>
                  {preview.lines.map((l, i) => (
                    <tr key={i} className="border-b border-border last:border-0">
                      <td className="px-3 py-1.5 font-mono text-text">{l.code}</td>
                      <td className="px-3 py-1.5 text-right font-mono tabular-nums text-text-dim">{l.debit ?? ''}</td>
                      <td className="px-3 py-1.5 text-right font-mono tabular-nums text-text-dim">{l.credit ?? ''}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </DialogContent>
        )}
      </Dialog>
    </AdminShell>
  );
}

function Row({ p, onPreview }: { p: PayoutRow; onPreview: () => void }) {
  const prepare = useAdminAction('Prepared');
  const approve = useAdminAction('Approved');
  const execute = useAdminAction('Executed');
  const reject = useAdminAction('Rejected');
  const tone = p.status === 'PAID' ? 'up' : p.status === 'REJECTED' ? 'down' : p.status === 'KYC_REQUIRED' ? 'warn' : 'info';

  return (
    <tr className="border-b border-border last:border-0">
      <td className="px-3 py-2 text-text">{p.user.email}</td>
      <td className="px-3 py-2 text-text-dim">{p.evalAccount.program.name}</td>
      <td className="px-3 py-2 font-mono tabular-nums text-text">{formatMoney(p.payableMinor / 100, p.currency)}</td>
      <td className="px-3 py-2"><Badge tone={tone as 'up' | 'down' | 'warn' | 'info'}>{p.status.replace(/_/g, ' ').toLowerCase()}</Badge></td>
      <td className="px-3 py-2 text-[11px] text-text-faint">{p.preparedBy ? `M ${p.preparedBy.slice(-4)}` : '—'} / {p.approvedBy ? `C ${p.approvedBy.slice(-4)}` : '—'}</td>
      <td className="px-3 py-2">
        <div className="flex flex-wrap gap-1">
          {p.status === 'UNDER_REVIEW' && !p.preparedBy && <Button size="sm" variant="secondary" onClick={() => prepare.mutate(() => adminApi.payoutPrepare(p.id))}>Prepare</Button>}
          {p.status === 'UNDER_REVIEW' && p.preparedBy && <><Button size="sm" variant="ghost" onClick={onPreview}>Preview</Button><Button size="sm" onClick={() => approve.mutate(() => adminApi.payoutApprove(p.id))}>Approve</Button></>}
          {p.status === 'APPROVED' && <Button size="sm" onClick={() => execute.mutate(() => adminApi.payoutExecute(p.id))}>Execute</Button>}
          {['UNDER_REVIEW', 'APPROVED'].includes(p.status) && <Button size="sm" variant="danger" onClick={() => reject.mutate(() => adminApi.payoutReject(p.id, 'rejected by staff'))}>Reject</Button>}
        </div>
      </td>
    </tr>
  );
}
