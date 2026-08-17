import { Body, Controller, Get, Param, Post, Query, Req, UseGuards } from '@nestjs/common';
import { FastifyRequest } from 'fastify';
import { z } from 'zod';
import { ZodValidationPipe } from '../../common/zod/zod-validation.pipe';
import { RateLimit, RateLimitGuard } from '../../common/rate-limit/rate-limit.guard';
import { SessionGuard } from '../auth/session.guard';
import { RolesGuard } from '../auth/roles.guard';
import { CurrentUser, Roles } from '../auth/decorators';
import { AuthedUser } from '../auth/auth.types';
import { PurchaseService } from './purchase.service';

const purchaseSchema = z.object({
  programSlug: z.string().min(1),
  method: z.enum(['MPESA', 'CARD', 'CRYPTO']).default('MPESA'),
  phone: z.string().regex(/^2547\d{8}$/, 'Enter a valid Safaricom number, e.g. 254712345678.'),
  couponCode: z.string().optional(),
  affiliateRef: z.string().optional(),
});
type PurchaseDto = z.infer<typeof purchaseSchema>;

@Controller('checkout')
export class CheckoutController {
  constructor(private readonly purchase: PurchaseService) {}

  @Get('quote')
  quote(@Query('program') program: string, @Query('coupon') coupon?: string, @Query('ref') ref?: string) {
    return this.purchase.quote(program, coupon, ref);
  }

  @Post()
  @UseGuards(SessionGuard, RateLimitGuard)
  @RateLimit({ key: 'checkout', max: 10 })
  buy(@CurrentUser() user: AuthedUser, @Body(new ZodValidationPipe(purchaseSchema)) dto: PurchaseDto, @Req() req: FastifyRequest) {
    return this.purchase.purchase(user.id, { ...dto, affiliateRef: dto.affiliateRef ?? (req.cookies as Record<string, string | undefined>)?.aurum_ref });
  }

  @Get(':id')
  @UseGuards(SessionGuard)
  status(@CurrentUser() user: AuthedUser, @Param('id') id: string) {
    return this.purchase.status(user.id, id);
  }

  @Post(':id/refund')
  @UseGuards(SessionGuard, RolesGuard)
  @Roles('RISK', 'ADMIN')
  refund(@CurrentUser() user: AuthedUser, @Param('id') id: string) {
    return this.purchase.refund(id, user.id);
  }
}
