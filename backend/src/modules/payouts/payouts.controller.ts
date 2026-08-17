import { Body, Controller, Get, Param, Post, UseGuards } from '@nestjs/common';
import { z } from 'zod';
import { ZodValidationPipe } from '../../common/zod/zod-validation.pipe';
import { SessionGuard } from '../auth/session.guard';
import { CurrentUser } from '../auth/decorators';
import { AuthedUser } from '../auth/auth.types';
import { PayoutService } from './payout.service';

const requestSchema = z.object({
  evalAccountId: z.string().min(1),
  method: z.enum(['MPESA', 'CRYPTO']).default('MPESA'),
  destination: z.string().min(4),
});
type RequestDto = z.infer<typeof requestSchema>;

/** Trader-facing payout endpoints. Admin queue lives in the admin module. */
@Controller('payouts')
@UseGuards(SessionGuard)
export class PayoutsController {
  constructor(private readonly payouts: PayoutService) {}

  @Get('eligibility/:evalAccountId')
  eligibility(@CurrentUser() user: AuthedUser, @Param('evalAccountId') id: string) {
    return this.payouts.eligibility(user.id, id);
  }

  @Post()
  request(@CurrentUser() user: AuthedUser, @Body(new ZodValidationPipe(requestSchema)) dto: RequestDto) {
    return this.payouts.request(user.id, dto.evalAccountId, dto.method, dto.destination);
  }

  @Get()
  history(@CurrentUser() user: AuthedUser) {
    return this.payouts.listOwn(user.id);
  }
}
