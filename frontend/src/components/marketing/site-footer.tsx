import Link from 'next/link';
import { Wordmark } from '@/components/brand/wordmark';
import { RiskWarningBar } from './risk-warning-bar';

const COLUMNS: { title: string; links: { href: string; label: string }[] }[] = [
  {
    title: 'Programs',
    links: [
      { href: '/programs', label: 'All programs' },
      { href: '/rules', label: 'Rulebook' },
      { href: '/affiliates', label: 'Affiliates' },
      { href: '/#how', label: 'How it works' },
    ],
  },
  {
    title: 'Trading',
    links: [
      { href: '/login', label: 'Sign in' },
      { href: '/dash', label: 'Dashboard' },
    ],
  },
  {
    title: 'Legal',
    links: [
      { href: '/legal/terms', label: 'Terms of purchase' },
      { href: '/legal/refunds', label: 'Refund policy' },
      { href: '/legal/disclosure', label: 'Simulated-trading disclosure' },
      { href: '/legal/privacy', label: 'Privacy' },
    ],
  },
];

export function SiteFooter() {
  return (
    <footer className="border-t border-border">
      <div className="mx-auto grid max-w-6xl grid-cols-2 gap-8 px-4 py-10 md:grid-cols-4">
        <div className="col-span-2 md:col-span-1">
          <Wordmark />
          <p className="mt-3 max-w-xs text-[13px] leading-relaxed text-text-dim">
            Transparent-by-design funded-trader evaluations. Rules you can read in full, pinned to your account and
            never changed retroactively.
          </p>
        </div>
        {COLUMNS.map((col) => (
          <div key={col.title}>
            <div className="mb-3 text-[12px] font-semibold uppercase tracking-widest text-text-faint">{col.title}</div>
            <ul className="space-y-2">
              {col.links.map((l) => (
                <li key={l.href}>
                  <Link href={l.href} className="text-[13px] text-text-dim hover:text-text">
                    {l.label}
                  </Link>
                </li>
              ))}
            </ul>
          </div>
        ))}
      </div>
      <RiskWarningBar />
    </footer>
  );
}
