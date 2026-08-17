'use client';
import * as React from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useQuery } from '@tanstack/react-query';
import { Wallet, ShieldCheck, ShieldX, Radar, LineChart, ScrollText, Search, LayoutGrid } from 'lucide-react';
import { Wordmark } from '@/components/brand/wordmark';
import { Badge } from '@/components/ui/badge';
import { authApi } from '@/lib/api';
import { cn } from '@/lib/cn';

const NAV = [
  { href: '/admin', label: 'Overview', icon: LayoutGrid },
  { href: '/admin/payouts', label: 'Payouts', icon: Wallet },
  { href: '/admin/kyc', label: 'KYC', icon: ShieldCheck },
  { href: '/admin/breaches', label: 'Breaches', icon: ShieldX },
  { href: '/admin/fraud', label: 'Fraud desk', icon: Radar },
  { href: '/admin/finance', label: 'Finance', icon: LineChart },
  { href: '/admin/evaluations', label: 'Evaluations', icon: Search },
  { href: '/admin/audit', label: 'Audit log', icon: ScrollText },
];

/** Backoffice chrome — restrained (less gold, denser). Gated to staff roles. */
export function AdminShell({ children }: { children: React.ReactNode }) {
  const router = useRouter();
  const pathname = usePathname();
  const me = useQuery({ queryKey: ['me'], queryFn: authApi.me });

  React.useEffect(() => {
    if (me.isError) router.replace('/login');
    else if (me.data && me.data.user.role === 'CLIENT') router.replace('/dash');
  }, [me.isError, me.data, router]);

  if (me.isLoading || !me.data || me.data.user.role === 'CLIENT') {
    return <div className="grid min-h-screen place-items-center text-text-dim">Loading…</div>;
  }

  return (
    <div className="flex min-h-screen">
      <aside className="w-56 shrink-0 border-r border-border bg-surface">
        <div className="border-b border-border px-4 py-3">
          <Link href="/"><Wordmark /></Link>
          <div className="mt-2"><Badge tone="info">Backoffice · {me.data.user.role}</Badge></div>
        </div>
        <nav className="p-2">
          {NAV.map((n) => {
            const active = pathname === n.href;
            const Icon = n.icon;
            return (
              <Link key={n.href} href={n.href} className={cn('flex items-center gap-2 rounded px-3 py-2 text-[13px]', active ? 'bg-surface-2 text-gold' : 'text-text-dim hover:text-text')}>
                <Icon size={15} /> {n.label}
              </Link>
            );
          })}
        </nav>
      </aside>
      <main className="min-w-0 flex-1 bg-bg">
        <div className="mx-auto max-w-5xl px-6 py-8">{children}</div>
      </main>
    </div>
  );
}

/** Compact admin table. */
export function AdminTable({ head, children }: { head: string[]; children: React.ReactNode }) {
  return (
    <div className="overflow-x-auto rounded-lg border border-border">
      <table className="w-full text-[12px]">
        <thead>
          <tr className="border-b border-border bg-surface-2 text-left text-[11px] uppercase tracking-wide text-text-faint">
            {head.map((h) => <th key={h} className="px-3 py-2 font-medium">{h}</th>)}
          </tr>
        </thead>
        <tbody>{children}</tbody>
      </table>
    </div>
  );
}
