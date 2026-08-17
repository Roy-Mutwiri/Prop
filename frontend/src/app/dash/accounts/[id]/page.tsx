'use client';
import * as React from 'react';
import Link from 'next/link';
import { use } from 'react';
import { useRouter } from 'next/navigation';
import { useQuery } from '@tanstack/react-query';
import { ArrowLeft, Wallet } from 'lucide-react';
import { Wordmark } from '@/components/brand/wordmark';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { ObjectivesInstrument } from '@/components/dashboard/objectives-instrument';
import { ObjectiveChecklist } from '@/components/dashboard/objective-checklist';
import { BreachView } from '@/components/dashboard/breach-view';
import { evalApi, ApiError, type AccountObjectives } from '@/lib/api';
import { formatMoney } from '@/lib/format';

export default function AccountDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const router = useRouter();
  const q = useQuery({ queryKey: ['evalAccount', id], queryFn: () => evalApi.account(id), refetchInterval: 2000 });

  React.useEffect(() => {
    if (q.isError && q.error instanceof ApiError && q.error.status === 401) router.replace('/login');
  }, [q.isError, q.error, router]);

  const o = q.data?.objectives;

  return (
    <div className="min-h-screen">
      <header className="border-b border-border bg-surface px-4 py-3">
        <div className="mx-auto flex max-w-5xl items-center justify-between">
          <Link href="/">
            <Wordmark />
          </Link>
          <Link href="/dash">
            <Button variant="ghost" size="sm">
              <ArrowLeft size={15} /> Dashboard
            </Button>
          </Link>
        </div>
      </header>

      <main className="mx-auto max-w-5xl space-y-6 px-4 py-8">
        {q.isLoading && <div className="text-[13px] text-text-dim">Loading objectives…</div>}
        {q.isError && !(q.error instanceof ApiError && q.error.status === 401) && (
          <div className="text-[13px] text-text-dim">Couldn&rsquo;t load this account.</div>
        )}

        {o && q.data && (
          <>
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h1 className="font-display text-2xl font-semibold text-text">{o.program.name}</h1>
                <div className="mt-1 flex items-center gap-2 text-[13px] text-text-dim">
                  <Badge tone={o.program.assetClass === 'FUTURES' ? 'info' : 'gold'}>{o.program.assetClass}</Badge>
                  <span>{o.phaseLabel}</span>
                  <span>· account #{o.evalAccountId.slice(-6)}</span>
                </div>
              </div>
              <Link href={`/trade/EURUSD`}>
                <Button variant="secondary" size="sm">Open terminal</Button>
              </Link>
            </div>

            {q.data.breach && <BreachView breach={q.data.breach} currency={o.program.currency} />}
            {o.canPass && o.status === 'ACTIVE' && (
              <div className="rounded-lg border border-ok/40 bg-up-bg px-4 py-3 text-[13px] text-ok">
                All objectives met — your next phase unlocks automatically at the next evaluation tick.
              </div>
            )}

            <ObjectivesInstrument o={o} />

            <div className="grid gap-6 lg:grid-cols-[1fr_320px]">
              <ObjectiveChecklist o={o} />
              <div className="space-y-6">
                {o.payout && <PayoutCard o={o} />}
                <Timeline events={q.data.timeline} />
              </div>
            </div>
          </>
        )}
      </main>
    </div>
  );
}

function PayoutCard({ o }: { o: AccountObjectives }) {
  const p = o.payout!;
  const cur = o.program.currency;
  return (
    <div className="rounded-lg border border-ok/40 bg-surface">
      <div className="flex items-center gap-2 border-b border-border px-4 py-2.5 text-[13px] font-semibold text-text">
        <Wallet size={15} className="text-ok" /> Payout eligibility
      </div>
      <div className="space-y-2 p-4 text-[13px]">
        <Row label="Simulated net profit" value={formatMoney(p.net, cur)} />
        <Row label="Your split" value={`${p.split}%`} />
        <div className="my-2 border-t border-border" />
        <Row label="Payable to you" value={formatMoney(p.payable, cur)} strong />
        <Link href="/dash/payouts" className="mt-3 block">
          <Button className="w-full" size="sm">Request payout</Button>
        </Link>
        <p className="text-[11px] leading-relaxed text-text-faint">
          Payouts go through KYC + a maker-checker review. They&rsquo;re real money from company funds; the account
          balance is simulated and resets after a payout.
        </p>
      </div>
    </div>
  );
}

function Timeline({ events }: { events: { from: string | null; to: string; reason: string | null; at: string }[] }) {
  return (
    <div className="rounded-lg border border-border bg-surface">
      <div className="border-b border-border px-4 py-2.5 text-[13px] font-semibold text-text">History</div>
      <ol className="space-y-3 p-4">
        {events.map((e, i) => (
          <li key={i} className="flex gap-3 text-[12px]">
            <span className="mt-1 h-1.5 w-1.5 shrink-0 rounded-full bg-gold" />
            <div>
              <div className="text-text">{e.to.replace(/_/g, ' ').toLowerCase()}</div>
              {e.reason && <div className="text-text-faint">{e.reason}</div>}
              <div className="text-text-faint">{new Date(e.at).toLocaleString()}</div>
            </div>
          </li>
        ))}
      </ol>
    </div>
  );
}

function Row({ label, value, strong }: { label: string; value: string; strong?: boolean }) {
  return (
    <div className="flex items-center justify-between">
      <span className="text-text-dim">{label}</span>
      <span className={`font-mono tabular-nums ${strong ? 'text-base font-semibold text-ok' : 'text-text'}`}>{value}</span>
    </div>
  );
}
