import { PaymentProvider, PurchaseInit } from './provider';

/** Typed stub for card challenge purchases (Stripe/Checkout.com). Not wired yet — slots in later. */
export class CardProviderStub implements PaymentProvider {
  readonly name = 'Card (not available)';
  readonly simulated = true;
  initiatePurchase(_input: PurchaseInit): Promise<{ providerRef: string; customerMessage: string }> {
    return Promise.reject(new Error('Card payments are not available yet.'));
  }
}
