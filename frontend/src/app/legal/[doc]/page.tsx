import { notFound } from 'next/navigation';
import { MarketingShell } from '@/components/marketing/marketing-shell';
import { Badge } from '@/components/ui/badge';

/**
 * Legal pages — DRAFT templates for counsel review (docs/BRAND.md §4, docs/OPERATIONS_NOTES.md §3.6).
 * Not legal advice; wording to be finalised with counsel before any real-money launch.
 */
const DOCS: Record<string, { title: string; body: string[] }> = {
  terms: {
    title: 'Terms of purchase',
    body: [
      'Aurum Funded sells access to a simulated trading evaluation (a skills-assessment service). Purchasing a challenge grants a simulated, non-executing account under a published rule-set that is pinned to your account at purchase.',
      'Passing an evaluation does not guarantee advancement, payout eligibility, or a funded simulated account; it is subject to rules compliance, risk thresholds, trading-day requirements, and review. Funded traders act as independent contractors, not employees.',
      'Fees are generally non-refundable except where stated in the Refund policy or required by law.',
    ],
  },
  refunds: {
    title: 'Refund policy',
    body: [
      'Evaluation fees are non-refundable once an account has been provisioned, except: (a) where no trading has started within the stated window, or (b) where required by applicable law.',
      'No refund is given where an account is deactivated for a rules or conduct breach.',
      'Where a fee-refund-on-first-payout benefit applies to a program, it is described on that program’s page and paid with the first eligible payout.',
    ],
  },
  disclosure: {
    title: 'Simulated-trading & risk disclosure',
    body: [
      'All Aurum Funded accounts — evaluation and funded — operate in a simulated, non-executing environment. No real capital is traded at any stage. Aurum Funded is not a broker, exchange, investment adviser, or money manager.',
      'Payouts are a reward for simulated performance, paid from Aurum Funded’s own funds. You never own an account, capital, or “profits”.',
      'Simulated or hypothetical results have inherent limitations and do not represent actual trading. No representation is made that any account will achieve profits or losses similar to those shown. Trading is high risk and most participants do not pass or receive a payout.',
    ],
  },
  privacy: {
    title: 'Privacy policy',
    body: [
      'We process the personal data needed to operate your account, evaluate performance, prevent fraud, and — at first payout — verify your identity (KYC). Identity documents are stored securely and served only via short-lived signed links.',
      'We do not sell your personal data. This draft is a placeholder pending counsel review.',
    ],
  },
  aml: {
    title: 'AML & KYC policy',
    body: [
      'Identity verification (KYC) is required before your first payout: a government-issued ID, proof of address, and a liveness/selfie check. The name on your payout destination must match your verified identity.',
      'We monitor for fraud and abuse and may pause a payout pending review. This draft is a placeholder pending counsel review.',
    ],
  },
};

export function generateStaticParams() {
  return Object.keys(DOCS).map((doc) => ({ doc }));
}

export default async function LegalPage({ params }: { params: Promise<{ doc: string }> }) {
  const { doc } = await params;
  const content = DOCS[doc];
  if (!content) notFound();

  return (
    <MarketingShell>
      <div className="mx-auto max-w-3xl px-4 py-16">
        <div className="flex items-center gap-3">
          <h1 className="font-display text-3xl font-semibold text-text">{content.title}</h1>
          <Badge tone="warn">Draft — for counsel review</Badge>
        </div>
        <div className="mt-6 space-y-4">
          {content.body.map((p, i) => (
            <p key={i} className="text-[14px] leading-relaxed text-text-dim">
              {p}
            </p>
          ))}
        </div>
      </div>
    </MarketingShell>
  );
}
