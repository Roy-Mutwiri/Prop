/**
 * Market-session predicates for the SimulatedFeed. When a market is closed the feed holds the last
 * price (no ticks). Two calendars:
 *   - FX/metals/indices: closed on the weekend (Fri ~21:00 UTC → Sun 22:00 UTC).
 *   - Futures (CME Globex): Sun 18:00 ET → Fri 17:00 ET, with a daily maintenance halt 17:00–18:00 ET.
 * Futures use Eastern Time with correct DST via Intl.DateTimeFormat — never a hardcoded UTC offset.
 */

/** {weekday 0=Sun..6=Sat, hour 0..23, minute} in America/New_York for a given instant. */
export function etParts(now: number): { weekday: number; hour: number; minute: number } {
  const fmt = new Intl.DateTimeFormat('en-US', {
    timeZone: 'America/New_York',
    weekday: 'short',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  });
  const parts = fmt.formatToParts(new Date(now));
  const get = (t: string) => parts.find((p) => p.type === t)?.value ?? '';
  const WD: Record<string, number> = { Sun: 0, Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6 };
  let hour = Number(get('hour'));
  if (hour === 24) hour = 0; // some engines emit "24" for midnight
  return { weekday: WD[get('weekday')] ?? 0, hour, minute: Number(get('minute')) };
}

/**
 * CME Globex closed? Open Sun 18:00 ET → Fri 17:00 ET, minus the daily maintenance hour 17:00–18:00 ET
 * (Mon–Thu). Approximation (ignores holidays) — sufficient for the sim venue.
 */
export function globexClosed(now: number): boolean {
  const { weekday, hour } = etParts(now);
  if (weekday === 6) return true; // Saturday: closed all day
  if (weekday === 0 && hour < 18) return true; // Sunday before 18:00 ET
  if (weekday === 5 && hour >= 17) return true; // Friday from 17:00 ET
  // Mon–Thu daily maintenance halt 17:00–17:59 ET
  if (weekday >= 1 && weekday <= 4 && hour === 17) return true;
  return false;
}

/** FX/metals/indices closed on the weekend (UTC). Rough: Sat all day + Sun before 22:00 + Fri after 22:00. */
export function fxClosed(now: number): boolean {
  const d = new Date(now);
  const day = d.getUTCDay(); // 0 Sun .. 6 Sat
  const h = d.getUTCHours();
  if (day === 6) return true;
  if (day === 0 && h < 22) return true;
  if (day === 5 && h >= 22) return true;
  return false;
}

/** True when the instrument's market is closed at `now` (hold last price). */
export function marketClosed(category: string, now: number): boolean {
  if (category === 'CRYPTO') return false; // 24/7
  if (category === 'FUTURES') return globexClosed(now);
  return fxClosed(now);
}
