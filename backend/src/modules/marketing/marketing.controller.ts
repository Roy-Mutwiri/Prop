import { Controller, Get, Query } from '@nestjs/common';
import { MarketingService } from './marketing.service';

/** Public marketing data (no auth) — all figures computed from the real DB. */
@Controller()
export class MarketingController {
  constructor(private readonly marketing: MarketingService) {}

  @Get('stats')
  stats() {
    return this.marketing.stats();
  }

  @Get('leaderboard')
  leaderboard(@Query('period') period?: string) {
    return this.marketing.leaderboard(period ?? 'all-time');
  }
}
