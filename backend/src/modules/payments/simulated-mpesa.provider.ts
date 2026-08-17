import { randomBytes } from 'crypto';
import { PaymentProvider, PurchaseInit } from './provider';

/**
 * DEMO M-Pesa provider. Returns a fake CheckoutRequestID and the "enter your PIN" message; it does NOT
 * deliver the callback itself — PurchaseService schedules a success callback a couple of seconds later
 * (mirroring a real STK confirmation). Used whenever LIVE_PAYMENTS is off or Daraja keys are absent.
 */
export class SimulatedMpesaProvider implements PaymentProvider {
  readonly name = 'M-Pesa (simulated demo)';
  readonly simulated = true;

  initiatePurchase(_input: PurchaseInit): Promise<{ providerRef: string; customerMessage: string }> {
    const providerRef = `ws_CO_${randomBytes(6).toString('hex')}`;
    return Promise.resolve({ providerRef, customerMessage: 'Enter your M-Pesa PIN on your phone to confirm the payment.' });
  }
}
