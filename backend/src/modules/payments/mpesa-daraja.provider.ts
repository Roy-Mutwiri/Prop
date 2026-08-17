import { Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PaymentProvider, PurchaseInit } from './provider';

/**
 * Real M-Pesa Daraja provider (STK push). Behind LIVE_PAYMENTS + keys. Ported from the Aurum Markets
 * broker. B2C payouts arrive in Phase 5. All network + secrets stay off unless explicitly enabled.
 */
export class MpesaDarajaProvider implements PaymentProvider {
  readonly name = 'M-Pesa Daraja';
  readonly simulated = false;
  private readonly logger = new Logger('MpesaDaraja');
  private readonly base: string;
  private token: { value: string; expiresAt: number } | null = null;

  constructor(private readonly config: ConfigService) {
    this.base = config.get<string>('MPESA_ENV') === 'production' ? 'https://api.safaricom.co.ke' : 'https://sandbox.safaricom.co.ke';
  }

  private async accessToken(): Promise<string> {
    if (this.token && this.token.expiresAt > Date.now() + 30_000) return this.token.value;
    const key = this.config.getOrThrow<string>('MPESA_CONSUMER_KEY');
    const secret = this.config.getOrThrow<string>('MPESA_CONSUMER_SECRET');
    const auth = Buffer.from(`${key}:${secret}`).toString('base64');
    const res = await fetch(`${this.base}/oauth/v1/generate?grant_type=client_credentials`, { headers: { Authorization: `Basic ${auth}` } });
    if (!res.ok) throw new Error(`Daraja OAuth failed: ${res.status}`);
    const body = (await res.json()) as { access_token: string; expires_in: string };
    this.token = { value: body.access_token, expiresAt: Date.now() + Number(body.expires_in) * 1000 };
    return this.token.value;
  }

  async initiatePurchase(input: PurchaseInit): Promise<{ providerRef: string; customerMessage: string }> {
    const shortcode = this.config.getOrThrow<string>('MPESA_SHORTCODE');
    const passkey = this.config.getOrThrow<string>('MPESA_PASSKEY');
    const callbackBase = this.config.getOrThrow<string>('MPESA_CALLBACK_BASE_URL');
    const now = new Date();
    const ts = `${now.getFullYear()}${pad(now.getMonth() + 1)}${pad(now.getDate())}${pad(now.getHours())}${pad(now.getMinutes())}${pad(now.getSeconds())}`;
    const password = Buffer.from(`${shortcode}${passkey}${ts}`).toString('base64');
    const token = await this.accessToken();

    const res = await fetch(`${this.base}/mpesa/stkpush/v1/processrequest`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        BusinessShortCode: shortcode,
        Password: password,
        Timestamp: ts,
        TransactionType: 'CustomerPayBillOnline',
        Amount: Math.round(input.amountKes),
        PartyA: input.phone,
        PartyB: shortcode,
        PhoneNumber: input.phone,
        CallBackURL: `${callbackBase}/api/v1/payments/mpesa/callback`,
        AccountReference: input.accountRef.slice(0, 12),
        TransactionDesc: 'Challenge fee',
      }),
    });
    const body = (await res.json()) as { CheckoutRequestID?: string; CustomerMessage?: string };
    if (!res.ok || !body.CheckoutRequestID) {
      this.logger.error(`STK push failed: ${res.status} ${JSON.stringify(body)}`);
      throw new Error('M-Pesa STK push failed.');
    }
    return { providerRef: body.CheckoutRequestID, customerMessage: body.CustomerMessage ?? 'Check your phone to complete the payment.' };
  }
}

const pad = (n: number) => String(n).padStart(2, '0');
