'use client';
import * as React from 'react';
import Link from 'next/link';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { ArrowLeft, Wallet, ShieldCheck } from 'lucide-react';
import { Wordmark } from '@/components/brand/wordmark';
import { Button } from '@/components/ui/button';
import { Field, Input } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';
import { Card, CardBody, CardHeader, CardTitle } from '@/components/ui/card';
import { useToast } from '@/components/ui/toast';
import { evalApi, payoutApi, kycApi, ApiError } from '@/lib/api';
import { formatMoney } from '@/lib/format';

export default function PayoutsPage() {
  const accounts = useQuery({ queryKey: ['evalAccounts'], queryFn: evalApi.accounts });
  const kyc = useQuery({ queryKey: ['kyc'], queryFn: kycApi.status });
  const history = useQuery({ queryKey: ['payouts'], queryFn: payoutApi.history, refetchInterval: 3000 });
  const funded = (accounts.data?.accounts ?? []).filter((a) => a.status === 'FUNDED_ACTIVE' || a.status === 'PAYOUT_REQUESTED');

  return (
    <div className="min-h-screen">
      <header className="border-b border-border bg-surface px-4 py-3">
        <div className="mx-auto flex max-w-3xl items-center justify-between">
          <Link href="/"><Wordmark /></Link>
          <Link href="/dash"><Button variant="ghost" size="sm"><ArrowLeft size={15} /> Dashboard</Button></Link>
        </div>
      </header>
      <main className="mx-auto max-w-3xl space-y-6 px-4 py-8">
        <h1 className="font-display text-2xl font-semibold text-text">Payouts</h1>

        {funded.length === 0 ? (
          <Card><CardBody className="text-[13px] text-text-dim">You need a funded account to request a payout.</CardBody></Card>
        ) : (
          funded.map((a) => <PayoutForm key={a.id} accountId={a.id} name={a.program.name} kycApproved={kyc.data?.status === 'APPROVED'} />)
        )}

        <Card>
          <CardHeader><CardTitle>Payout history</CardTitle></CardHeader>
          <CardBody>
            {(history.data ?? []).length === 0 ? (
              <p className="text-[13px] text-text-faint">No payouts yet.</p>
            ) : (
              <div className="space-y-2">
                {history.data!.map((p) => (
                  <div key={p.id} className="flex items-center justify-between rounded border border-border bg-surface-2 px-3 py-2 text-[13px]">
                    <div className="flex items-center gap-2">
                      <span className="font-mono text-text">{formatMoney(p.payableMinor / 100, p.currency)}</span>
                      <span className="text-text-faint">to {p.destination}</span>
                    </div>
                    <div className="flex items-center gap-2">
                      <span className="text-[11px] text-text-faint">{new Date(p.createdAt).toLocaleDateString()}</span>
                      <PayoutBadge status={p.status} />
                    </div>
                  </div>
                ))}
              </div>
            )}
          </CardBody>
        </Card>
      </main>
    </div>
  );
}

function PayoutForm({ accountId, name, kycApproved }: { accountId: string; name: string; kycApproved: boolean }) {
  const { toast } = useToast();
  const qc = useQueryClient();
  const [phone, setPhone] = React.useState('2547');
  const el = useQuery({ queryKey: ['eligibility', accountId], queryFn: () => payoutApi.eligibility(accountId) });
  const request = useMutation({
    mutationFn: () => payoutApi.request({ evalAccountId: accountId, method: 'MPESA', destination: phone }),
    onSuccess: (r) => {
      toast({ title: r.status === 'KYC_REQUIRED' ? 'Payout requested — KYC needed' : 'Payout requested', tone: 'success' });
      qc.invalidateQueries({ queryKey: ['payouts'] });
      qc.invalidateQueries({ queryKey: ['eligibility', accountId] });
    },
    onError: (e) => toast({ title: 'Request failed', description: e instanceof ApiError ? e.message : 'Try again.', tone: 'error' }),
  });

  const e = el.data;
  return (
    <Card>
      <CardHeader><CardTitle>{name}</CardTitle></CardHeader>
      <CardBody className="space-y-4">
        {e && (
          <dl className="space-y-1.5 text-[13px]">
            <Row label="Simulated net profit" value={formatMoney(e.netProfitMinor / 100, e.currency)} />
            <Row label="Your split" value={`${e.splitPct}%`} />
            <Row label="Payable to you" value={formatMoney(e.payableMinor / 100, e.currency)} strong />
            <Row label="Minimum" value={formatMoney(e.minimumMinor / 100, e.currency)} />
          </dl>
        )}
        {e && !e.eligible ? (
          <div className="rounded border border-warn/40 bg-surface-2 px-3 py-2 text-[12px] text-warn">{e.reasons.join(' ')}</div>
        ) : !kycApproved ? (
          <div className="flex items-center justify-between rounded border border-border bg-surface-2 px-3 py-2.5">
            <div className="flex items-center gap-2 text-[13px] text-text-dim"><ShieldCheck size={16} className="text-gold" /> Verify your identity (KYC) to withdraw.</div>
            <Link href="/dash/kyc"><Button size="sm">Complete KYC</Button></Link>
          </div>
        ) : (
          <div className="space-y-3">
            <Field label="M-Pesa number" htmlFor={`ph-${accountId}`}>
              <Input id={`ph-${accountId}`} value={phone} onChange={(ev) => setPhone(ev.target.value)} placeholder="254712345678" />
            </Field>
            <Button onClick={() => request.mutate()} disabled={request.isPending || !/^2547\d{8}$/.test(phone)}>
              <Wallet size={15} /> {request.isPending ? 'Requesting…' : 'Request payout'}
            </Button>
            <p className="text-[11px] text-text-faint">Payouts are real money from company funds; the account balance is simulated and resets to its starting balance after a payout.</p>
          </div>
        )}
      </CardBody>
    </Card>
  );
}

function PayoutBadge({ status }: { status: string }) {
  const tone = status === 'PAID' ? 'up' : status === 'REJECTED' ? 'down' : status === 'KYC_REQUIRED' ? 'warn' : 'info';
  return <Badge tone={tone as 'up' | 'down' | 'warn' | 'info'}>{status.replace(/_/g, ' ').toLowerCase()}</Badge>;
}

function Row({ label, value, strong }: { label: string; value: string; strong?: boolean }) {
  return (
    <div className="flex items-center justify-between">
      <span className="text-text-dim">{label}</span>
      <span className={`font-mono tabular-nums ${strong ? 'text-base font-semibold text-ok' : 'text-text'}`}>{value}</span>
    </div>
  );
}
