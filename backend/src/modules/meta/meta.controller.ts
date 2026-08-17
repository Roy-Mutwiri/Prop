import { Controller, Get } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';

/** Public metadata: health + the demo-mode flags the frontend uses to render banners. */
@Controller()
export class MetaController {
  constructor(private readonly config: ConfigService) {}

  @Get('health')
  health() {
    return { status: 'ok', ts: new Date().toISOString() };
  }

  @Get('config')
  publicConfig() {
    const livePayments = this.config.get<boolean>('LIVE_PAYMENTS') ?? false;
    const livePayouts = this.config.get<boolean>('LIVE_PAYOUTS') ?? false;
    const liveMarketData = this.config.get<boolean>('LIVE_MARKET_DATA') ?? false;
    return {
      brand: 'Aurum Funded',
      // All trading is simulated by design; "demo mode" means sandbox payments / seeded data.
      simulatedTrading: true,
      livePayments,
      livePayouts,
      liveMarketData,
      demoMode: !(livePayments && livePayouts),
    };
  }
}
