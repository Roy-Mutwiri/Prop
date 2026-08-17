import { Body, Controller, Post } from '@nestjs/common';
import { PurchaseService } from './purchase.service';
import { parseDarajaStkCallback } from './provider';

/** Public M-Pesa Daraja webhook. Unauthenticated (trust rests on the unguessable CheckoutRequestID +
 *  idempotency). Always ACKs Safaricom with ResultCode 0 so it doesn't retry into an error loop. */
@Controller('payments')
export class PaymentsController {
  constructor(private readonly purchase: PurchaseService) {}

  @Post('mpesa/callback')
  async mpesaCallback(@Body() body: unknown) {
    const cb = parseDarajaStkCallback(body);
    if (!cb) return { ResultCode: 0, ResultDesc: 'Ignored' };
    await this.purchase.handleStkCallback(cb);
    return { ResultCode: 0, ResultDesc: 'Accepted' };
  }
}
