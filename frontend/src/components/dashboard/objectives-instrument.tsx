'use client';
import * as React from 'react';
import type { AccountObjectives } from '@/lib/api';
import { formatMoney } from '@/lib/format';

/**
 * THE signature element (DESIGN_NOTES §8.3) with real data. One instrument-grade chart showing the
 * account's equity curve against the three thresholds it lives between: the gold profit-target line,
 * the red max/trailing-drawdown floor (which ratchets and locks), and the amber daily-loss line with
 * a live reset countdown. The distance between the curve and the floors IS the trader's risk headroom.
 */
export function ObjectivesInstrument({ o }: { o: AccountObjectives }) {
  const W = 720;
  const H = 260;
  const padL = 8;
  const padR = 8;
  const padT = 16;
  const padB = 16;

  const curve = o.equityCurve.length ? o.equityCurve : [{ t: Date.now(), equity: o.equity }];
  const lines = [o.targetEquity, o.drawdownFloor, o.dailyLossFloor].filter((v): v is number => v !== null);
  const values = [...curve.map((p) => p.equity), ...lines, o.initial];
  let min = Math.min(...values);
  let max = Math.max(...values);
  const span = max - min || 1;
  min -= span * 0.08;
  max += span * 0.08;

  const x = (i: number) => padL + (i / Math.max(curve.length - 1, 1)) * (W - padL - padR);
  const y = (v: number) => padT + (1 - (v - min) / (max - min)) * (H - padT - padB);
  const poly = curve.map((p, i) => `${x(i).toFixed(1)},${y(p.equity).toFixed(1)}`).join(' ');

  const reset = useResetCountdown(o.program.dayBoundaryTz, o.program.dayBoundaryTime);

  return (
    <div className="rounded-lg border border-border bg-surface p-4">
      <div className="mb-3 flex items-center justify-between">
        <div>
          <div className="text-[13px] font-semibold text-text">Objectives</div>
          <div className="text-[11px] text-text-faint">{o.phaseLabel} · ruleset v{o.program.ruleSetVersion}</div>
        </div>
        <div className="text-right">
          <div className="font-mono text-lg font-semibold tabular-nums text-text">{formatMoney(o.equity, o.program.currency)}</div>
          <div className={`text-[11px] tabular-nums ${o.floatingPnl >= 0 ? 'text-up' : 'text-down'}`}>
            equity · floating {o.floatingPnl >= 0 ? '+' : '−'}{formatMoney(Math.abs(o.floatingPnl), o.program.currency)}
          </div>
        </div>
      </div>

      <div className="overflow-x-auto">
        <svg viewBox={`0 0 ${W} ${H}`} className="h-[260px] w-full min-w-[560px]" role="img" aria-label="Objectives chart">
          {o.targetEquity !== null && <ThresholdLine y={y(o.targetEquity)} color="var(--target)" label={`Target ${formatMoney(o.targetEquity, o.program.currency, 0)}`} W={W} dash />}
          {o.dailyLossFloor !== null && <ThresholdLine y={y(o.dailyLossFloor)} color="var(--daily)" label={`Daily floor ${formatMoney(o.dailyLossFloor, o.program.currency, 0)}`} W={W} dash />}
          {o.drawdownFloor !== null && <ThresholdLine y={y(o.drawdownFloor)} color="var(--floor)" label={`Max-DD floor ${formatMoney(o.drawdownFloor, o.program.currency, 0)}`} W={W} />}
          {/* starting balance reference */}
          <line x1={padL} y1={y(o.initial)} x2={W - padR} y2={y(o.initial)} stroke="var(--border)" strokeWidth="1" />
          <polyline points={poly} fill="none" stroke="var(--gold)" strokeWidth="2" />
          {curve.length > 0 && <circle cx={x(curve.length - 1)} cy={y(curve[curve.length - 1].equity)} r="3" fill="var(--gold-strong)" />}
        </svg>
      </div>

      <div className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-[11px] text-text-dim">
        <Legend color="var(--target)" label="Profit target" />
        <Legend color="var(--daily)" label={`Daily loss · resets ${o.program.dayBoundaryTime} ${tzAbbr(o.program.dayBoundaryTz)}${reset ? ` in ${reset}` : ''}`} />
        <Legend color="var(--floor)" label="Max drawdown floor" />
      </div>
    </div>
  );
}

function ThresholdLine({ y, color, label, W, dash }: { y: number; color: string; label: string; W: number; dash?: boolean }) {
  return (
    <g>
      <line x1={8} y1={y} x2={W - 8} y2={y} stroke={color} strokeWidth="1.5" strokeDasharray={dash ? '4 3' : undefined} />
      <text x={W - 10} y={y - 4} textAnchor="end" fontSize="10" fill={color} className="font-mono">
        {label}
      </text>
    </g>
  );
}

function Legend({ color, label }: { color: string; label: string }) {
  return (
    <span className="inline-flex items-center gap-1.5">
      <span className="inline-block h-2 w-2 rounded-sm" style={{ backgroundColor: color }} />
      {label}
    </span>
  );
}

function tzAbbr(tz: string): string {
  if (tz.includes('New_York')) return 'ET';
  if (tz.includes('Berlin') || tz.includes('Prague')) return 'CET';
  if (tz.includes('London')) return 'UK';
  return tz.split('/').pop() ?? tz;
}

/** Live "in Xh Ym" countdown to the next daily boundary in the program timezone. */
function useResetCountdown(tz: string, boundaryTime: string): string | null {
  const [txt, setTxt] = React.useState<string | null>(null);
  React.useEffect(() => {
    const compute = () => {
      const [bh, bm] = boundaryTime.split(':').map(Number);
      const parts = new Intl.DateTimeFormat('en-US', { timeZone: tz, hour: '2-digit', minute: '2-digit', hour12: false }).formatToParts(new Date());
      let h = Number(parts.find((p) => p.type === 'hour')?.value ?? 0);
      if (h === 24) h = 0;
      const m = Number(parts.find((p) => p.type === 'minute')?.value ?? 0);
      const mins = (bh * 60 + bm - (h * 60 + m) + 1440) % 1440 || 1440;
      setTxt(`${Math.floor(mins / 60)}h ${mins % 60}m`);
    };
    compute();
    const t = setInterval(compute, 30_000);
    return () => clearInterval(t);
  }, [tz, boundaryTime]);
  return txt;
}
