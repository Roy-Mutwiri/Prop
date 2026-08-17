'use client';
import { useQuery } from '@tanstack/react-query';
import { AdminShell, AdminTable } from '@/components/admin/admin-shell';
import { adminApi } from '@/lib/api';

interface Log { id: string; action: string; actorId: string | null; targetType: string | null; targetId: string | null; createdAt: string }

export default function AdminAudit() {
  const logs = useQuery({ queryKey: ['admin-audit'], queryFn: () => adminApi.audit(), refetchInterval: 5000 });
  const rows = (logs.data ?? []) as unknown as Log[];
  return (
    <AdminShell>
      <h1 className="mb-5 font-display text-2xl font-semibold text-text">Audit log</h1>
      <AdminTable head={['When', 'Action', 'Actor', 'Target']}>
        {rows.map((l) => (
          <tr key={l.id} className="border-b border-border last:border-0">
            <td className="px-3 py-2 text-text-faint">{new Date(l.createdAt).toLocaleString()}</td>
            <td className="px-3 py-2 font-mono text-text">{l.action}</td>
            <td className="px-3 py-2 font-mono text-[11px] text-text-faint">{l.actorId?.slice(-6) ?? 'system'}</td>
            <td className="px-3 py-2 font-mono text-[11px] text-text-faint">{l.targetType ? `${l.targetType}:${l.targetId?.slice(-6)}` : '—'}</td>
          </tr>
        ))}
      </AdminTable>
    </AdminShell>
  );
}
