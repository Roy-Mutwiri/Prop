/**
 * Straight-line REFERENCE implementations (plain JS numbers) for the breach rules — deliberately
 * independent of evaluators.ts, so property tests can confirm the Decimal engine agrees over thousands
 * of randomized equity sequences. Test-only; not wired into the app.
 */

/** First index at which intraday-trailing DD breaches (running equity-peak watermark), else null. */
export function refTrailingIntradayFirstBreach(
  seq: number[],
  initial: number,
  trail: number,
  lockAtInitial: boolean,
  lockBuffer: number,
): number | null {
  let wm = initial;
  const lockTarget = initial + lockBuffer;
  for (let i = 0; i < seq.length; i++) {
    const eq = seq[i];
    wm = Math.max(wm, eq);
    let floor = wm - trail;
    if (lockAtInitial && floor >= lockTarget) floor = lockTarget;
    if (eq < floor) return i;
  }
  return null;
}

/** First index at which static max-drawdown breaches, else null. */
export function refStaticFirstBreach(seq: number[], initial: number, drawdown: number): number | null {
  const floor = initial - drawdown;
  for (let i = 0; i < seq.length; i++) if (seq[i] < floor) return i;
  return null;
}

/** First index at which the daily-loss limit breaches given a fixed anchor, else null. */
export function refDailyLossFirstBreach(seq: number[], anchor: number, limit: number): number | null {
  const floor = anchor - limit;
  for (let i = 0; i < seq.length; i++) if (seq[i] < floor) return i;
  return null;
}
