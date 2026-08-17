import { Decimal } from '../../common/money/decimal';

/**
 * Trailing / static drawdown floor math (pure Decimal). See docs/OPERATIONS_NOTES.md §2.3.
 *
 * A trailing floor tracks a running high-water `watermark` (peak equity for intraday programs, or peak
 * end-of-day balance for EOD programs) and sits `trail` below it. Optional lock-at-initial: once the
 * floor climbs to `initial + lockBuffer`, it FREEZES there forever (Topstep buffer 0; Apex/MFFU +100).
 * Because the watermark is monotonic non-decreasing, `watermark − trail` is monotonic too, so once it
 * reaches the lock target it stays ≥ it — the freeze is simply a cap at the lock target.
 */

export type WatermarkMode = 'intraday' | 'eod';

/** New watermark after observing a reference value (intraday equity peak, or EOD close balance). */
export function updateWatermark(prev: Decimal, reference: Decimal): Decimal {
  return Decimal.max(prev, reference);
}

/** Trailing floor = watermark − trail, frozen at (initial + lockBuffer) once reached (if lockAtInitial). */
export function trailingFloor(
  watermark: Decimal,
  trail: Decimal,
  lockAtInitial: boolean,
  lockBuffer: Decimal,
  initial: Decimal,
): Decimal {
  const raw = watermark.minus(trail);
  if (!lockAtInitial) return raw;
  const lockTarget = initial.plus(lockBuffer);
  return raw.gte(lockTarget) ? lockTarget : raw;
}

/** Static floor = initial − drawdown (never moves). */
export function staticFloor(initial: Decimal, drawdown: Decimal): Decimal {
  return initial.minus(drawdown);
}
