import { MarketingShell, SectionHeading } from '@/components/marketing/marketing-shell';
import { ProgramsGrid } from '@/components/marketing/programs-grid';

export default function ProgramsPage() {
  return (
    <MarketingShell>
      <div className="mx-auto max-w-6xl px-4 py-16">
        <SectionHeading
          eyebrow="Programs"
          title="Evaluation programs"
          subtitle="FX and futures challenges. Every number below is rendered from the same rule data the engine enforces — see the full rulebook for each program."
        />
        <div className="mt-10">
          <ProgramsGrid />
        </div>
      </div>
    </MarketingShell>
  );
}
