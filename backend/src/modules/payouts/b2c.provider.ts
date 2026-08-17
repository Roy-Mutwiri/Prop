import { randomBytes } from 'crypto';
import { ConfigService } from '@nestjs/config';

/** A payout rail (M-Pesa B2C / crypto / transfer). Only kicks off; the result confirms via callback. */
export interface PayoutRail {
  readonly name: string;
  readonly simulated: boolean;
  initiatePayout(input: { payoutId: string; amountKes: number; phone: string }): Promise<{ providerRef: string }>;
}

/** DEMO B2C rail — returns a fake ref; PayoutService self-delivers the result callback. */
export class SimulatedB2CProvider implements PayoutRail {
  readonly name = 'M-Pesa B2C (simulated demo)';
  readonly simulated = true;
  initiatePayout(): Promise<{ providerRef: string }> {
    return Promise.resolve({ providerRef: `b2c_${randomBytes(6).toString('hex')}` });
  }
}

/**
 * Real M-Pesa B2C — behind LIVE_PAYOUTS. Needs a pre-computed RSA SecurityCredential (initiator password
 * encrypted with Safaricom's cert) + B2C API approval. Stubbed off until real payout credentials exist.
 */
export class MpesaB2CProvider implements PayoutRail {
  readonly name = 'M-Pesa B2C (Daraja)';
  readonly simulated = false;
  constructor(private readonly _config: ConfigService) {}
  initiatePayout(): Promise<{ providerRef: string }> {
    return Promise.reject(new Error('Live M-Pesa B2C is not configured (needs LIVE_PAYOUTS + SecurityCredential).'));
  }
}

/** Pick the rail: real B2C only when LIVE_PAYOUTS is on and keys are present; otherwise the simulator. */
export function selectRail(config: ConfigService): PayoutRail {
  const live = config.get<boolean>('LIVE_PAYOUTS');
  const hasKeys = !!config.get<string>('MPESA_CONSUMER_KEY');
  return live && hasKeys ? new MpesaB2CProvider(config) : new SimulatedB2CProvider();
}
