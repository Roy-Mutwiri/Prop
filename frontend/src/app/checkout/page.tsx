'use client';
import * as React from 'react';
import { Suspense } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { useQuery } from '@tanstack/react-query';
import { Check, Smartphone, Loader2, ArrowRight } from 'lucide-react';
import { Wordmark } from '@/components/brand/wordmark';
import { Button } from '@/components/ui/button';
import { Field, Input } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';
import { checkoutApi, programsApi, ApiError, type PurchaseStatusResult } from '@/lib/api';
import { formatMoney } from '@/lib/format';

export default function CheckoutPage() {
  return (
    <Suspense fallback={<div className="grid min-h-screen place-items-center text-text-dim">Loading…</div>}>
      <CheckoutFlow />
    </Suspense>
  );
}

function CheckoutFlow() {
  const params = useSearchParams();
  const slug = params.get('program') ?? '';
  const refFromUrl = params.get('ref') ?? undefined;

  const [step, setStep] = React.useState(1);
  const [couponInput, setCouponInput] = React.useState('');
  const [coupon, setCoupon] = React.useState<string | undefined>(undefined);
  const [ref, setRef] = React.useState<string | undefined>(refFromUrl);

  // Capture ?ref= into a cookie for attribution (last-click).
  React.useEffect(() => {
    if (refFromUrl) {
      document.cookie = `aurum_ref=${encodeURIComponent(refFromUrl)}; path=/; max-age=${30 * 86400}`;
      setRef(refFromUrl);
    } else {
      const m = document.cookie.match(/(?:^|; )aurum_ref=([^;]+)/);
      if (m) setRef(decodeURIComponent(m[1]));
    }
  }, [refFromUrl]);

  const program = useQuery({ queryKey: ['program', slug], queryFn: () => programsApi.detail(slug), enabled: !!slug });
  const quote = useQuery({ queryKey: ['quote', slug, coupon, ref], queryFn: () => checkoutApi.quote(slug, coupon, ref), enabled: !!slug });

  if (!slug) {
    return (
      <Shell>
        <div className="rounded-lg border border-border bg-surface p-6 text-center text-[13px] text-text-dim">
          No program selected. <Link href="/programs" className="text-gold hover:underline">Browse programs</Link>.
        </div>
      </Shell>
    );
  }

  return (
    <Shell>
      <Steps step={step} />
      {program.isLoading || quote.isLoading ? (
        <div className="rounded-lg border border-border bg-surface p-6 text-[13px] text-text-dim">Loading…</div>
      ) : program.isError || !program.data || !quote.data ? (
        <div className="rounded-lg border border-border bg-surface p-6 text-[13px] text-text-dim">Program not found.</div>
      ) : (
        <div className="space-y-6">
          {step === 1 && (
            <>
              <div className="rounded-lg border border-border bg-surface p-5">
                <div className="flex items-center justify-between">
                  <h2 className="font-display text-xl font-semibold text-text">{program.data.name}</h2>
                  <Badge tone={program.data.assetClass === 'FUTURES' ? 'info' : 'gold'}>{program.data.assetClass}</Badge>
                </div>
                <dl className="mt-4 grid grid-cols-2 gap-3 text-[13px] sm:grid-cols-4">
                  <Fact label="Account size" value={formatMoney(program.data.accountSize, program.data.currency, 0)} />
                  <Fact label="Profit split" value={`${program.data.profitSplitPct}%`} />
                  <Fact label="Phases" value={String(program.data.phases.length)} />
                  <Fact label="Fee" value={formatMoney(program.data.feeMinor / 100, program.data.feeCurrency)} />
                </dl>
              </div>
              <div className="flex justify-end">
                <Button onClick={() => setStep(2)}>Continue <ArrowRight size={15} /></Button>
              </div>
            </>
          )}

          {step === 2 && (
            <>
              <div className="rounded-lg border border-border bg-surface p-5">
                <h2 className="text-sm font-semibold text-text">Price</h2>
                <div className="mt-4 flex gap-2">
                  <Input value={couponInput} onChange={(e) => setCouponInput(e.target.value)} placeholder="Coupon code" className="uppercase" />
                  <Button variant="secondary" onClick={() => setCoupon(couponInput.trim() || undefined)}>Apply</Button>
                </div>
                {quote.data.coupon && (
                  <p className={`mt-2 text-[12px] ${quote.data.coupon.valid ? 'text-ok' : 'text-warn'}`}>
                    {quote.data.coupon.valid ? `Coupon ${quote.data.coupon.code} applied.` : quote.data.coupon.reason}
                  </p>
                )}
                {ref && <p className="mt-2 text-[12px] text-text-faint">Referred by {ref}</p>}
                <dl className="mt-4 space-y-1.5 border-t border-border pt-4 text-[13px]">
                  <PriceRow label="Fee" value={formatMoney(quote.data.baseMinor / 100, quote.data.currency)} />
                  {quote.data.discountMinor > 0 && <PriceRow label="Discount" value={`− ${formatMoney(quote.data.discountMinor / 100, quote.data.currency)}`} tone="up" />}
                  <div className="border-t border-border pt-2">
                    <PriceRow label="Total" value={formatMoney(quote.data.totalMinor / 100, quote.data.currency)} strong />
                  </div>
                </dl>
              </div>
              <div className="flex justify-between">
                <Button variant="ghost" onClick={() => setStep(1)}>Back</Button>
                <Button onClick={() => setStep(3)}>Continue to payment <ArrowRight size={15} /></Button>
              </div>
            </>
          )}

          {step === 3 && <PayStep slug={slug} coupon={coupon} ref={ref} total={quote.data.totalMinor} currency={quote.data.currency} onBack={() => setStep(2)} />}
        </div>
      )}
    </Shell>
  );
}

function PayStep({ slug, coupon, ref, total, currency, onBack }: { slug: string; coupon?: string; ref?: string; total: number; currency: string; onBack: () => void }) {
  const [phone, setPhone] = React.useState('2547');
  const [purchaseId, setPurchaseId] = React.useState<string | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  const [busy, setBusy] = React.useState(false);

  const status = useQuery<PurchaseStatusResult>({
    queryKey: ['purchase', purchaseId],
    queryFn: () => checkoutApi.status(purchaseId!),
    enabled: !!purchaseId,
    refetchInterval: (q) => (q.state.data && ['CONFIRMED', 'FAILED', 'REFUNDED'].includes(q.state.data.status) ? false : 1500),
  });

  const send = async () => {
    setBusy(true);
    setError(null);
    try {
      const res = await checkoutApi.purchase({ programSlug: slug, method: 'MPESA', phone, couponCode: coupon, affiliateRef: ref });
      setPurchaseId(res.purchaseId);
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'Could not start the payment.');
    } finally {
      setBusy(false);
    }
  };

  const s = status.data?.status;
  if (s === 'CONFIRMED' && status.data?.account) {
    return (
      <div className="rounded-lg border border-ok/40 bg-surface p-6 text-center">
        <div className="mx-auto grid h-12 w-12 place-items-center rounded-full bg-up-bg text-ok"><Check size={24} /></div>
        <h2 className="mt-4 font-display text-xl font-semibold text-text">Account provisioned</h2>
        <p className="mt-1 text-[13px] text-text-dim">Payment received. Your simulated account is ready.</p>
        <div className="mx-auto mt-5 max-w-xs space-y-1.5 rounded border border-border bg-surface-2 p-4 text-left text-[13px]">
          <PriceRow label="Account" value={`#${status.data.account.login}`} />
          <PriceRow label="Server" value={status.data.account.server ?? '—'} />
          <PriceRow label="Size" value={formatMoney(status.data.program.accountSize, status.data.program.currency, 0)} />
        </div>
        <div className="mt-5 flex justify-center gap-2">
          <Link href={`/dash/accounts/${status.data.account.id}`}><Button>View objectives</Button></Link>
          <Link href="/trade/EURUSD"><Button variant="secondary">Open terminal</Button></Link>
        </div>
      </div>
    );
  }
  if (s === 'FAILED') {
    return (
      <div className="rounded-lg border border-down/40 bg-surface p-6 text-center text-[13px] text-down">
        Payment failed or was cancelled. <button className="text-gold hover:underline" onClick={() => setPurchaseId(null)}>Try again</button>.
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="rounded-lg border border-border bg-surface p-5">
        <div className="mb-2 flex items-center gap-2 text-sm font-semibold text-text">
          <Smartphone size={16} className="text-gold" /> Pay with M-Pesa
        </div>
        <p className="mb-4 text-[12px] text-text-faint">You&rsquo;ll get an STK prompt on your phone. Sandbox demo — no real money moves.</p>
        <Field label="M-Pesa number" htmlFor="phone" error={error ?? undefined}>
          <Input id="phone" inputMode="numeric" value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="254712345678" disabled={!!purchaseId} />
        </Field>
        <div className="mt-3 text-[13px] text-text-dim">
          Total to pay: <span className="font-mono text-text">{formatMoney(total / 100, currency)}</span>
        </div>

        {purchaseId ? (
          <div className="mt-4 flex items-center gap-2 rounded border border-border bg-surface-2 px-3 py-2.5 text-[13px] text-text-dim">
            <Loader2 size={15} className="animate-spin text-gold" />
            {s === 'PENDING' || !s ? 'Prompt sent — enter your M-Pesa PIN on your phone…' : 'Confirming…'}
          </div>
        ) : (
          <Button className="mt-4 w-full" onClick={send} disabled={busy || !/^2547\d{8}$/.test(phone)}>
            {busy ? 'Sending…' : 'Send M-Pesa prompt'}
          </Button>
        )}
      </div>
      {!purchaseId && (
        <div className="flex justify-start">
          <Button variant="ghost" onClick={onBack}>Back</Button>
        </div>
      )}
    </div>
  );
}

function Shell({ children }: { children: React.ReactNode }) {
  return (
    <div className="min-h-screen">
      <header className="border-b border-border bg-surface px-4 py-3">
        <div className="mx-auto flex max-w-2xl items-center justify-between">
          <Link href="/"><Wordmark /></Link>
          <Badge tone="warn">Demo checkout</Badge>
        </div>
      </header>
      <main className="mx-auto max-w-2xl px-4 py-8">{children}</main>
    </div>
  );
}

function Steps({ step }: { step: number }) {
  const labels = ['Program', 'Price', 'Pay'];
  return (
    <div className="mb-6 flex items-center gap-2">
      {labels.map((l, i) => (
        <React.Fragment key={l}>
          <div className={`flex items-center gap-2 text-[12px] ${i + 1 <= step ? 'text-gold' : 'text-text-faint'}`}>
            <span className={`grid h-5 w-5 place-items-center rounded-full text-[10px] ${i + 1 <= step ? 'bg-gold text-bg' : 'border border-border'}`}>{i + 1}</span>
            {l}
          </div>
          {i < labels.length - 1 && <div className="h-px flex-1 bg-border" />}
        </React.Fragment>
      ))}
    </div>
  );
}

function Fact({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <div className="text-[11px] uppercase tracking-wide text-text-faint">{label}</div>
      <div className="font-mono text-[13px] tabular-nums text-text">{value}</div>
    </div>
  );
}

function PriceRow({ label, value, strong, tone }: { label: string; value: string; strong?: boolean; tone?: 'up' }) {
  return (
    <div className="flex items-center justify-between">
      <span className="text-text-dim">{label}</span>
      <span className={`font-mono tabular-nums ${strong ? 'text-base font-semibold text-text' : tone === 'up' ? 'text-up' : 'text-text'}`}>{value}</span>
    </div>
  );
}
