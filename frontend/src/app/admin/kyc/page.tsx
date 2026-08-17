'use client';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { AdminShell, AdminTable } from '@/components/admin/admin-shell';
import { Button } from '@/components/ui/button';
import { useToast } from '@/components/ui/toast';
import { adminApi, ApiError } from '@/lib/api';

interface KycRow { userId: string; legalName: string | null; user: { email: string }; updatedAt: string }

export default function AdminKyc() {
  const qc = useQueryClient();
  const { toast } = useToast();
  const queue = useQuery({ queryKey: ['admin-kyc'], queryFn: adminApi.kycQueue, refetchInterval: 4000 });
  const review = useMutation({
    mutationFn: (v: { userId: string; decision: 'APPROVED' | 'REJECTED' }) => adminApi.kycReview(v.userId, v.decision),
    onSuccess: (_r, v) => { toast({ title: `KYC ${v.decision.toLowerCase()}`, tone: 'success' }); qc.invalidateQueries({ queryKey: ['admin-kyc'] }); },
    onError: (e) => toast({ title: 'Failed', description: e instanceof ApiError ? e.message : '', tone: 'error' }),
  });
  const rows = (queue.data ?? []) as unknown as KycRow[];

  return (
    <AdminShell>
      <h1 className="mb-5 font-display text-2xl font-semibold text-text">KYC review</h1>
      <AdminTable head={['Email', 'Legal name', 'Submitted', 'Decision']}>
        {rows.map((k) => (
          <tr key={k.userId} className="border-b border-border last:border-0">
            <td className="px-3 py-2 text-text">{k.user.email}</td>
            <td className="px-3 py-2 text-text-dim">{k.legalName ?? '—'}</td>
            <td className="px-3 py-2 text-text-faint">{new Date(k.updatedAt).toLocaleString()}</td>
            <td className="px-3 py-2">
              <div className="flex gap-1">
                <Button size="sm" onClick={() => review.mutate({ userId: k.userId, decision: 'APPROVED' })}>Approve</Button>
                <Button size="sm" variant="danger" onClick={() => review.mutate({ userId: k.userId, decision: 'REJECTED' })}>Reject</Button>
              </div>
            </td>
          </tr>
        ))}
        {rows.length === 0 && <tr><td colSpan={4} className="px-3 py-6 text-center text-text-faint">No pending KYC.</td></tr>}
      </AdminTable>
    </AdminShell>
  );
}
