'use client';
import Link from 'next/link';
import { useQuery } from '@tanstack/react-query';
import { programsApi, ProgramSummary } from '@/lib/api';
import { formatMoney } from '@/lib/format';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';

const MODEL_LABEL: Record<string, string> = {
  ONE_STEP: '1 Step',
  TWO_STEP: '2 Step',
  THREE_STEP: '3 Step',
  INSTANT: 'Instant',
};

export function ProgramsGrid({ limit }: { limit?: number }) {
  const { data, isLoading, isError } = useQuery({ queryKey: ['programs'], queryFn: programsApi.list });

  if (isLoading) return <GridSkeleton />;
  if (isError) return <p className="text-[13px] text-text-dim">Couldn&rsquo;t load programs. Please refresh.</p>;

  const programs = (data?.programs ?? []).slice(0, limit ?? undefined);
  if (programs.length === 0) return <p className="text-[13px] text-text-dim">No programs are available yet.</p>;

  return (
    <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
      {programs.map((p) => (
        <ProgramCard key={p.slug} program={p} />
      ))}
    </div>
  );
}

function ProgramCard({ program: p }: { program: ProgramSummary }) {
  const evalPhases = p.phases.filter((ph) => ph.kind === 'EVALUATION').length;
  return (
    <div className="flex flex-col rounded-lg border border-border bg-surface p-5">
      <div className="mb-3 flex items-center justify-between">
        <Badge tone={p.assetClass === 'FUTURES' ? 'info' : 'gold'}>{p.assetClass}</Badge>
        <span className="text-[11px] uppercase tracking-wide text-text-faint">{MODEL_LABEL[p.model] ?? p.model}</span>
      </div>
      <div className="font-mono text-2xl font-semibold tabular-nums text-text">
        {formatMoney(p.accountSize, p.currency, 0)}
      </div>
      <div className="mt-1 text-[13px] text-text-dim">{p.name}</div>
      <dl className="mt-4 space-y-1.5 text-[13px]">
        <Row label="Evaluation" value={`${evalPhases} phase${evalPhases === 1 ? '' : 's'}`} />
        <Row label="Profit split" value={`${p.profitSplitPct}%`} />
        <Row label="Fee" value={formatMoney(p.feeMinor / 100, p.feeCurrency)} />
      </dl>
      <div className="mt-5 flex gap-2">
        <Link href={`/programs/${p.slug}`} className="flex-1">
          <Button variant="secondary" size="sm" className="w-full">
            Details
          </Button>
        </Link>
        <Link href={`/checkout?program=${p.slug}`} className="flex-1">
          <Button size="sm" className="w-full">
            Buy
          </Button>
        </Link>
      </div>
    </div>
  );
}

function Row({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex items-center justify-between">
      <dt className="text-text-dim">{label}</dt>
      <dd className="font-mono tabular-nums text-text">{value}</dd>
    </div>
  );
}

function GridSkeleton() {
  return (
    <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
      {Array.from({ length: 3 }).map((_, i) => (
        <div key={i} className="h-56 animate-pulse rounded-lg border border-border bg-surface" />
      ))}
    </div>
  );
}
