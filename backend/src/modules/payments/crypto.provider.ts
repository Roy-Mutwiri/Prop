import { PaymentProvider, PurchaseInit } from './provider';

/** Typed stub for USDT/crypto challenge purchases (the dominant international rail). Slots in later. */
export class CryptoProviderStub implements PaymentProvider {
  readonly name = 'Crypto/USDT (not available)';
  readonly simulated = true;
  initiatePurchase(_input: PurchaseInit): Promise<{ providerRef: string; customerMessage: string }> {
    return Promise.reject(new Error('Crypto payments are not available yet.'));
  }
}
