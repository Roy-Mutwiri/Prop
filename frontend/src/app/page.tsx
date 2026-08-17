import Link from 'next/link';
import { MarketingShell, SectionHeading } from '@/components/marketing/marketing-shell';
import { StatsBand } from '@/components/marketing/stats-band';
import { ObjectivesPreview } from '@/components/marketing/objectives-preview';
import { ProgramsGrid } from '@/components/marketing/programs-grid';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';

const STEPS = [
  {
    n: '1',
    title: 'Buy a challenge',
    body: 'Pick an FX or futures program. Pay with M-Pesa or crypto. Your simulated account is provisioned instantly.',
  },
  {
    n: '2',
    title: 'Trade the objectives',
    body: 'Hit the profit target without breaching the daily loss or max drawdown — all shown live, with the exact numbers.',
  },
  {
    n: '3',
    title: 'Get funded & paid',
    body: 'Pass, and trade a funded simulated account. Request a payout of your profit split — real money from our funds.',
  },
];

export default function HomePage() {
  return (
    <MarketingShell>
      {/* Hero */}
      <section className="border-b border-border">
        <div className="mx-auto grid max-w-6xl items-center gap-10 px-4 py-16 md:grid-cols-2 md:py-24">
          <div>
            <Badge tone="gold">Simulated trading · real payouts</Badge>
            <h1 className="mt-4 font-display text-4xl font-semibold leading-tight tracking-tight text-text md:text-5xl">
              Funded trading you can actually read the rules of.
            </h1>
            <p className="mt-4 max-w-lg text-[15px] leading-relaxed text-text-dim">
              Prove your skill on a simulated account under rules published in full and pinned to your account at
              purchase — they can never change retroactively. Earn a real profit split, paid to M-Pesa or crypto.
            </p>
            <div className="mt-7 flex flex-wrap gap-3">
              <Link href="/programs">
                <Button size="lg">Get funded</Button>
              </Link>
              <Link href="/rules">
                <Button variant="secondary" size="lg">
                  Read the rulebook
                </Button>
              </Link>
            </div>
          </div>
          <ObjectivesPreview />
        </div>
      </section>

      {/* Stats */}
      <section className="mx-auto max-w-6xl px-4 py-12">
        <StatsBand />
      </section>

      {/* How it works */}
      <section id="how" className="border-t border-border">
        <div className="mx-auto max-w-6xl px-4 py-16">
          <SectionHeading eyebrow="How it works" title="Three honest steps" />
          <div className="mt-8 grid gap-4 md:grid-cols-3">
            {STEPS.map((s) => (
              <div key={s.n} className="rounded-lg border border-border bg-surface p-5">
                <div className="grid h-8 w-8 place-items-center rounded bg-surface-2 font-mono text-sm text-gold">
                  {s.n}
                </div>
                <h3 className="mt-4 text-sm font-semibold text-text">{s.title}</h3>
                <p className="mt-2 text-[13px] leading-relaxed text-text-dim">{s.body}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Programs */}
      <section className="border-t border-border">
        <div className="mx-auto max-w-6xl px-4 py-16">
          <div className="mb-8 flex items-end justify-between">
            <SectionHeading eyebrow="Programs" title="Choose your account" />
            <Link href="/programs" className="hidden text-[13px] text-gold hover:underline md:block">
              View all →
            </Link>
          </div>
          <ProgramsGrid limit={3} />
        </div>
      </section>
    </MarketingShell>
  );
}
