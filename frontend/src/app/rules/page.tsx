'use client';
import { useQuery } from '@tanstack/react-query';
import { MarketingShell, SectionHeading } from '@/components/marketing/marketing-shell';
import { programsApi, RulebookProgram, RenderedRule } from '@/lib/api';
import { formatMoney } from '@/lib/format';
import { Badge } from '@/components/ui/badge';

/**
 * The rulebook — rendered ENTIRELY from the published rule data (GET /rules), never hand-written.
 * The same generator writes docs/RULEBOOK.md, so this page and the engine can never disagree.
 */
export default function RulesPage() {
  const { data, isLoading, isError } = useQuery({ queryKey: ['rules'], queryFn: programsApi.rules });

  return (
    <MarketingShell>
      <div className="mx-auto max-w-4xl px-4 py-16">
        <SectionHeading
          eyebrow="Rulebook"
          title="Every rule, in full"
          subtitle="Generated directly from each program's published rule-set. Rules are pinned to your account at purchase and can never change retroactively."
        />

        {isLoading && <p className="mt-10 text-[13px] text-text-dim">Loading the rulebook…</p>}
        {isError && <p className="mt-10 text-[13px] text-text-dim">Couldn&rsquo;t load the rulebook. Please refresh.</p>}

        <div className="mt-10 space-y-12">
          {data?.programs.map((program) => (
            <ProgramRules key={program.slug} program={program} />
          ))}
        </div>
      </div>
    </MarketingShell>
  );
}

function ProgramRules({ program }: { program: RulebookProgram }) {
  return (
    <section id={program.slug} className="scroll-mt-20">
      <div className="flex flex-wrap items-center gap-3">
        <h3 className="font-display text-2xl font-semibold text-text">{program.name}</h3>
        <Badge tone={program.assetClass === 'FUTURES' ? 'info' : 'gold'}>{program.assetClass}</Badge>
      </div>
      <p className="mt-2 text-[13px] text-text-dim">
        Account size {formatMoney(program.accountSize, program.currency, 0)} · fee{' '}
        {formatMoney(program.feeMinor / 100, program.feeCurrency)} · profit split {program.profitSplitPct}% · day
        boundary {program.dayBoundaryTz} ·{' '}
        <span className="font-mono text-text-faint">
          ruleset v{program.version} ({program.hash.slice(0, 12)}…)
        </span>
      </p>

      <div className="mt-5 space-y-5">
        {program.phases.map((phase) => (
          <RuleTable key={phase.index} title={phase.label} rules={phase.rules} />
        ))}
        {program.funded.length > 0 && <RuleTable title="Funded account" rules={program.funded} />}
      </div>
    </section>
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
