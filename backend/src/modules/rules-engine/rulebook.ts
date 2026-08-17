import { AssetClass } from '@prisma/client';
import { Rule, RuleSetDoc } from './rule-set.schema';

/**
 * RULEBOOK generator — the single source of truth for how rules read to humans. Produces BOTH a
 * structured object (rendered by the marketing `/rules` page, so marketing can't contradict the
 * engine) and Markdown (written to docs/RULEBOOK.md). Given a program + its pinned rule-set doc.
 */

export interface RenderedRule {
  key: string;
  label: string;
  value: string;
  help?: string;
}

export interface RulebookPhase {
  index: number;
  kind: 'EVALUATION' | 'FUNDED';
  label: string;
  rules: RenderedRule[];
}

export interface RulebookProgram {
  slug: string;
  name: string;
  assetClass: AssetClass;
  accountSize: number;
  currency: string;
  feeMinor: number;
  feeCurrency: string;
  model: string;
  profitSplitPct: number;
  dayBoundaryTz: string;
  version: number;
  hash: string;
  phases: RulebookPhase[];
  funded: RenderedRule[];
}

export interface ProgramInput {
  slug: string;
  name: string;
  assetClass: AssetClass;
  accountSize: number;
  currency: string;
  priceMinor: number;
  priceCurrency: string;
  model: string;
  profitSplitPct: number;
  dayBoundaryTz: string;
  phases: { index: number; kind: 'EVALUATION' | 'FUNDED'; label: string }[];
}

// ── formatting helpers ──

function fmtMoney(amount: number, currency: string): string {
  const s = Math.abs(amount) >= 1000 ? amount.toLocaleString('en-US', { maximumFractionDigits: 0 }) : String(amount);
  return `${currency === 'USD' ? '$' : currency + ' '}${s}`;
}

/** Render a pct-or-amount threshold as "10% ($10,000)" or "$2,000". */
function fmtThreshold(t: { pct?: number; amount?: number }, accountSize: number, currency: string): string {
  if (t.pct !== undefined) {
    const equiv = (accountSize * t.pct) / 100;
    return `${t.pct}% (${fmtMoney(equiv, currency)})`;
  }
  return fmtMoney(t.amount ?? 0, currency);
}

const anchorLabel: Record<string, string> = {
  day_start_balance: 'anchored to the day-start balance',
  max_balance_equity: 'anchored to the higher of day-start balance or equity',
  session_start_balance: 'anchored to the session-start balance',
};

/** Render one rule to a label/value/help triple, given the program context. */
export function renderRule(rule: Rule, program: ProgramInput): RenderedRule {
  const { accountSize, currency } = program;
  switch (rule.type) {
    case 'profit_target':
      return {
        key: rule.type,
        label: 'Profit target',
        value: fmtThreshold(rule.target, accountSize, currency),
        help: 'Reached on CLOSED balance — floating profit never passes a phase.',
      };
    case 'max_daily_loss':
      return {
        key: rule.type,
        label: 'Max daily loss',
        value: fmtThreshold(rule.limit, accountSize, currency),
        help: `Resets at the day boundary (${program.dayBoundaryTz}); ${anchorLabel[rule.anchor]}. Checked on live equity.`,
      };
    case 'static_max_drawdown':
      return {
        key: rule.type,
        label: 'Max drawdown (static)',
        value: fmtThreshold(rule.drawdown, accountSize, currency),
        help: 'A fixed floor below the initial balance — it never moves.',
      };
    case 'trailing_max_drawdown': {
      const lock = rule.lockAtInitial
        ? ` Locks once it reaches the starting balance${rule.lockBuffer ? ` + ${fmtMoney(rule.lockBuffer, currency)}` : ''}.`
        : '';
      return {
        key: rule.type,
        label: `Max drawdown (trailing, ${rule.basis === 'eod' ? 'end-of-day' : 'intraday'})`,
        value: fmtThreshold(rule.trail, accountSize, currency),
        help: `The floor trails your ${rule.basis === 'eod' ? 'end-of-day balance' : 'intraday equity peak'} upward.${lock}`,
      };
    }
    case 'consistency':
      return {
        key: rule.type,
        label: 'Consistency',
        value: `Best day ≤ ${rule.maxBestDayPct}% of total profit`,
        help: 'Checked at pass/payout time. We show the exact extra profit you need on other days.',
      };
    case 'min_trading_days':
      return {
        key: rule.type,
        label: 'Minimum trading days',
        value: rule.requireProfitable
          ? `${rule.days} profitable day(s)`
          : `${rule.days} day(s)`,
        help: rule.requireProfitable && rule.profitableThresholdPct !== undefined
          ? `A profitable day nets ≥ ${rule.profitableThresholdPct}% of the initial balance.`
          : 'A trading day is any day with at least one trade.',
      };
    case 'position_limit': {
      const parts: string[] = [];
      if (rule.maxContracts !== undefined) parts.push(`${rule.maxContracts} contracts (micros count 1/10)`);
      if (rule.maxLots !== undefined) parts.push(`${rule.maxLots} lots`);
      if (rule.maxOpenPositions !== undefined) parts.push(`${rule.maxOpenPositions} open positions`);
      return { key: rule.type, label: 'Position limit', value: parts.join(', ') || '—' };
    }
    case 'news_blackout':
      return {
        key: rule.type,
        label: 'News restriction',
        value: `No new trades ${rule.minutesBefore}m before / ${rule.minutesAfter}m after high-impact news`,
        help: rule.action === 'block' ? 'Orders in the window are blocked.' : 'Trades in the window are flagged for review.',
      };
    case 'weekend_holding':
      return {
        key: rule.type,
        label: 'Weekend holding',
        value: rule.allowed ? 'Allowed' : 'Not allowed — positions must be closed before the weekend',
      };
    case 'flat_by_close':
      return {
        key: rule.type,
        label: 'Flat by close',
        value: `Close all positions by ${rule.time} ${rule.tz}`,
      };
    case 'inactivity':
      return {
        key: rule.type,
        label: 'Inactivity',
        value: `Account expires after ${rule.days} days without a trade`,
      };
  }
}

/** Build the structured rulebook for one program from its pinned rule-set doc. */
export function buildRulebookProgram(
  program: ProgramInput,
  doc: RuleSetDoc,
  version: number,
  hash: string,
): RulebookProgram {
  const phaseRules = doc.rules.filter((r) => r.scope === 'phase');
  const fundedRules = doc.rules.filter((r) => r.scope === 'funded');

  const phases: RulebookPhase[] = program.phases
    .filter((p) => p.kind === 'EVALUATION')
    .map((p) => ({
      index: p.index,
      kind: p.kind,
      label: p.label,
      rules: phaseRules
        .filter((r) => r.phaseIndex === undefined || r.phaseIndex === p.index)
        .map((r) => renderRule(r, program)),
    }));

  return {
    slug: program.slug,
    name: program.name,
    assetClass: program.assetClass,
    accountSize: program.accountSize,
    currency: program.currency,
    feeMinor: program.priceMinor,
    feeCurrency: program.priceCurrency,
    model: program.model,
    profitSplitPct: program.profitSplitPct,
    dayBoundaryTz: program.dayBoundaryTz,
    version,
    hash,
    phases,
    funded: fundedRules.map((r) => renderRule(r, program)),
  };
}

// ── Markdown serialization (docs/RULEBOOK.md) ──

function fee(program: RulebookProgram): string {
  const major = (program.feeMinor / 100).toLocaleString('en-US', { minimumFractionDigits: 2 });
  return `${program.feeCurrency === 'USD' ? '$' : program.feeCurrency + ' '}${major}`;
}

export function programToMarkdown(program: RulebookProgram): string {
  const lines: string[] = [];
  lines.push(`## ${program.name}`);
  lines.push('');
  lines.push(
    `**${program.assetClass}** · account size ${fmtMoney(program.accountSize, program.currency)} · ` +
      `fee ${fee(program)} · profit split ${program.profitSplitPct}% · ` +
      `day boundary ${program.dayBoundaryTz} · ruleset v${program.version} (\`${program.hash.slice(0, 12)}…\`)`,
  );
  lines.push('');
  for (const phase of program.phases) {
    lines.push(`### ${phase.label}`);
    lines.push('');
    lines.push('| Objective | Value | Notes |');
    lines.push('|---|---|---|');
    for (const r of phase.rules) lines.push(`| ${r.label} | ${r.value} | ${r.help ?? ''} |`);
    lines.push('');
  }
  if (program.funded.length) {
    lines.push('### Funded account');
    lines.push('');
    lines.push('| Rule | Value | Notes |');
    lines.push('|---|---|---|');
    for (const r of program.funded) lines.push(`| ${r.label} | ${r.value} | ${r.help ?? ''} |`);
    lines.push('');
  }
  return lines.join('\n');
}

export function rulebookToMarkdown(programs: RulebookProgram[]): string {
  const header = [
    '# Aurum Funded — Rulebook',
    '',
    '> **Generated from rule data — do not edit by hand.** Every program below is rendered directly',
    '> from its published, versioned rule-set (`RuleSet.rulesJson`). The same generator powers the',
    '> `/rules` page, so this rulebook and the platform can never disagree. Rules are pinned to your',
    '> account at purchase and can never change retroactively (honest-by-design principle #2).',
    '',
    `_Regenerate with \`npm run rulebook\`._`,
    '',
    '---',
    '',
  ].join('\n');
  return header + programs.map(programToMarkdown).join('\n---\n\n');
}
