import Link from 'next/link';
import { MarketingShell, SectionHeading } from '@/components/marketing/marketing-shell';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';

const TIERS = [
  { name: 'Starter', rate: '10%', req: 'Approved affiliates' },
  { name: 'Growth', rate: '15%', req: '10+ referred purchases / month' },
  { name: 'Partner', rate: '20%', req: '30+ referred purchases / month' },
];

export default function AffiliatesPage() {
  return (
    <MarketingShell>
      <div className="mx-auto max-w-4xl px-4 py-16">
        <SectionHeading
          eyebrow="Affiliates"
          title="Earn a commission on every challenge you refer"
          subtitle="Share your link, and earn a percentage of each challenge fee from traders you refer. Last-click attribution, a 30-day cookie, and transparent commission accrual."
        />

        <div className="mt-10 grid gap-4 sm:grid-cols-3">
          {TIERS.map((t) => (
            <div key={t.name} className="rounded-lg border border-border bg-surface p-5">
              <Badge tone="gold">{t.name}</Badge>
              <div className="mt-3 font-mono text-3xl font-semibold text-text">{t.rate}</div>
              <div className="mt-1 text-[13px] text-text-dim">of each referred challenge fee</div>
              <div className="mt-3 text-[12px] text-text-faint">{t.req}</div>
            </div>
          ))}
        </div>

        <div className="mt-10 rounded-lg border border-border bg-surface p-6">
          <h3 className="text-sm font-semibold text-text">How it works</h3>
          <ol className="mt-3 space-y-2 text-[13px] text-text-dim">
            <li>1. Get approved and receive your referral code.</li>
            <li>2. Share your link — <span className="font-mono text-text-faint">aurumfunded.com/programs?ref=YOURCODE</span>. The referral is captured for 30 days (last click).</li>
            <li>3. When a referred trader buys a challenge, your commission accrues automatically and is paid on the affiliate payout cycle.</li>
          </ol>
          <p className="mt-4 text-[12px] leading-relaxed text-text-faint">
            Commissions accrue only on confirmed purchases, after any refund window. We don&rsquo;t publish inflated
            earnings projections — what you earn depends on the traders you refer. The affiliate dashboard with your
            clicks, conversions, and accrued commissions is coming soon.
          </p>
          <Link href="/register" className="mt-5 inline-block">
            <Button>Become an affiliate</Button>
          </Link>
        </div>
      </div>
    </MarketingShell>
  );
}
