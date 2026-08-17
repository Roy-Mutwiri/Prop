import { Logger } from '@nestjs/common';
import { anchorFor } from './anchors';
import { FeedAdapter, FeedInstrument, TickHandler } from './feed-adapter';
import { marketClosed } from './sessions';

/**
 * DEMO feed: a mean-reverting random walk per instrument, with occasional volatility bursts and
 * per-market session closures — crypto 24/7; FX/metals/indices closed on the weekend; FUTURES on the
 * CME Globex calendar (Sun 18:00 → Fri 17:00 ET with a daily 17:00–18:00 ET maintenance halt). Closed
 * markets hold their last price. Clearly labelled "Simulated (demo)". Emits ~5 ticks/sec/symbol so the
 * gateway's ≤4/sec coalescing is exercised.
 */
export class SimulatedFeed implements FeedAdapter {
  readonly name = 'Simulated (demo)';
  private readonly logger = new Logger('SimulatedFeed');
  private timer: NodeJS.Timeout | null = null;
  private readonly state = new Map<string, { mid: number; anchor: number; vol: number }>();
  private instruments: FeedInstrument[] = [];

  start(instruments: FeedInstrument[], onTick: TickHandler): void {
    this.instruments = instruments;
    for (const i of instruments) {
      const a = anchorFor(i.symbol);
      this.state.set(i.symbol, { mid: a.price, anchor: a.price, vol: a.vol });
    }
    const TICK_MS = 200; // 5 ticks/sec/symbol
    this.timer = setInterval(() => {
      const now = Date.now();
      for (const inst of this.instruments) {
        if (marketClosed(inst.category, now)) continue; // hold last price when the market is closed
        const s = this.state.get(inst.symbol);
        if (!s) continue;
        const burst = Math.random() < 0.03 ? 4 : 1; // occasional volatility burst
        const shock = (Math.random() - 0.5) * 2 * s.vol * burst * s.anchor;
        const pull = (s.anchor - s.mid) * 0.015; // mean reversion
        s.mid = Math.max(s.mid + shock + pull, s.anchor * 0.2);
        onTick({ symbol: inst.symbol, mid: s.mid, ts: now });
      }
    }, TICK_MS);
    this.logger.log(`Started — ${instruments.length} instruments @ ${TICK_MS}ms`);
  }

  stop(): void {
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
  }
}
