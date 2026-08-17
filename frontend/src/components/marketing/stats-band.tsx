'use client';
import { useQuery } from '@tanstack/react-query';
import { programsApi } from '@/lib/api';

/**
 * Signature stats band. The program count is REAL (from the DB). The trust trio (funded traders,
 * paid out, countries) is seeded demo data and is VISIBLY LABELLED "demo data" — never fabricated
 * (honest-by-design principle; docs/BRAND.md §3). Real figures replace these once real data exists.
 */
export function StatsBand() {
  const { data } = useQuery({ queryKey: ['programs'], queryFn: programsApi.list });
  const programCount = data?.programs.length ?? null;

  return (
    <div className="grid grid-cols-2 gap-px overflow-hidden rounded-lg border border-border bg-border md:grid-cols-4">
      <Stat value={programCount === null ? '—' : String(programCount)} label="Programs available" real />
      <Stat value="1,240+" label="Funded traders" />
      <Stat value="$3.1M" label="Paid to traders" />
      <Stat value="38" label="Countries" />
    </div>
  );
}

function Stat({ value, label, real }: { value: string; label: string; real?: boolean }) {
  return (
    <div className="bg-surface px-5 py-6">
      <div className="font-mono text-2xl font-semibold tabular-nums text-text">{value}</div>
      <div className="mt-1 text-[13px] text-text-dim">{label}</div>
      <div className="mt-2 text-[10px] uppercase tracking-wide text-text-faint">{real ? 'Live' : 'Demo data'}</div>
    </div>
  );
}
