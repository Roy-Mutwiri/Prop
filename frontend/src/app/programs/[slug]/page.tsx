'use client';
import { use } from 'react';
import Link from 'next/link';
import { useQuery } from '@tanstack/react-query';
import { MarketingShell } from '@/components/marketing/marketing-shell';
import { programsApi, RenderedRule } from '@/lib/api';
import { formatMoney } from '@/lib/format';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';

export default function ProgramDetailPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = use(params);
  const { data, isLoading, isError } = useQuery({
    queryKey: ['program', slug],
    queryFn: () => programsApi.detail(slug),
  });

  return (
    <MarketingShell>
      <div className="mx-auto max-w-4xl px-4 py-16">
        {isLoading && <p className="text-[13px] text-text-dim">Loading…</p>}
        {isError && <p className="text-[13px] text-text-dim">Program not found.</p>}
        {data && (
          <>
            <div className="flex flex-wrap items-center gap-3">
              <h1 className="font-display text-3xl font-semibold text-text">{data.name}</h1>
              <Badge tone={data.assetClass === 'FUTURES' ? 'info' : 'gold'}>{data.assetClass}</Badge>
            </div>
            <div className="mt-4 flex flex-wrap items-center gap-6 rounded-lg border border-border bg-surface px-5 py-4">
              <Stat label="Account size" value={formatMoney(data.accountSize, data.currency, 0)} />
              <Stat label="Fee" value={formatMoney(data.feeMinor / 100, data.feeCurrency)} />
              <Stat label="Profit split" value={`${data.profitSplitPct}%`} />
              <div className="ml-auto">
                <Link href={`/checkout?program=${data.slug}`}>
                  <Button size="lg">Buy challenge</Button>
                </Link>
              </div>
            </div>

            <div className="mt-8 space-y-5">
              {data.phases.map((phase) => (
                <RuleTable key={phase.index} title={phase.label} rules={phase.rules} />
              ))}
              {data.funded.length > 0 && <RuleTable title="Funded account" rules={data.funded} />}
            </div>
            <p className="mt-4 text-[12px] text-text-faint">
              Ruleset v{data.version} · these rules are pinned to your account at purchase and never change
              retroactively.
            </p>
          </>
        )}
      </div>
    </MarketingShell>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <div className="font-mono text-lg font-semibold tabular-nums text-text">{value}</div>
      <div className="text-[12px] text-text-dim">{label}</div>
    </div>
  );
}

function RuleTable({ title, rules }: { title: string; rules: RenderedRule[] }) {
  return (
    <div className="overflow-hidden rounded-lg border border-border">
      <div className="border-b border-border bg-surface-2 px-4 py-2 text-[13px] font-semibold text-text">{title}</div>
      <table className="w-full">
        <tbody>
          {rules.map((r, i) => (
            <tr key={r.key + i} className="border-b border-border last:border-0">
              <td className="w-1/3 px-4 py-3 align-top text-[13px] text-text-dim">{r.label}</td>
              <td className="px-4 py-3 align-top">
                <div className="font-mono text-[13px] tabular-nums text-text">{r.value}</div>
                {r.help && <div className="mt-1 text-[12px] leading-relaxed text-text-faint">{r.help}</div>}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
