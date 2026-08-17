/**
 * Trading-day boundary math (pure, DST-correct via Intl.DateTimeFormat). A program's daily rules reset
 * at `boundaryTime` (HH:MM) in `tz` (futures 17:00 America/New_York; FX 00:00 Europe/Berlin). The
 * trading day runs [boundary, nextBoundary), so a fill at EXACTLY the boundary second counts for the
 * NEW day. See docs/OPERATIONS_NOTES.md §2.2.
 */

export interface TzParts {
  year: number;
  month: number; // 1..12
  day: number; // 1..31
  hour: number; // 0..23
  minute: number;
  weekday: number; // 0=Sun..6=Sat
}

const WD: Record<string, number> = { Sun: 0, Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6 };

/** Wall-clock parts of an instant in a given IANA timezone. */
export function tzParts(ts: number, tz: string): TzParts {
  const fmt = new Intl.DateTimeFormat('en-US', {
    timeZone: tz,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    weekday: 'short',
    hour12: false,
  });
  const p = fmt.formatToParts(new Date(ts));
  const get = (t: string) => p.find((x) => x.type === t)?.value ?? '';
  let hour = Number(get('hour'));
  if (hour === 24) hour = 0; // some engines emit "24" for midnight
  return {
    year: Number(get('year')),
    month: Number(get('month')),
    day: Number(get('day')),
    hour,
    minute: Number(get('minute')),
    weekday: WD[get('weekday')] ?? 0,
  };
}

function boundaryMinutes(boundaryTime: string): number {
  const [h, m] = boundaryTime.split(':').map(Number);
  return h * 60 + m;
}

/**
 * The trading-day key (YYYY-MM-DD) an instant belongs to. If the local time is before the boundary, the
 * instant belongs to the PREVIOUS calendar day's session. Date decrement uses a noon-UTC anchor so it is
 * immune to DST (it's pure calendar arithmetic, not a wall-clock shift).
 */
export function dayKey(ts: number, tz: string, boundaryTime: string): string {
  const { year, month, day, hour, minute } = tzParts(ts, tz);
  const beforeBoundary = hour * 60 + minute < boundaryMinutes(boundaryTime);
  const anchor = new Date(Date.UTC(year, month - 1, day, 12));
  if (beforeBoundary) anchor.setUTCDate(anchor.getUTCDate() - 1);
  return anchor.toISOString().slice(0, 10);
}

/** True when the instant's wall-clock in `tz` is exactly the boundary minute (for the 60s snapshot job). */
export function isBoundaryMinute(ts: number, tz: string, boundaryTime: string): boolean {
  const { hour, minute } = tzParts(ts, tz);
  return hour * 60 + minute === boundaryMinutes(boundaryTime);
}

/** Whole days between two instants (for inactivity: days since the last trade). */
export function daysBetween(fromTs: number, toTs: number): number {
  return Math.floor((toTs - fromTs) / 86_400_000);
}
