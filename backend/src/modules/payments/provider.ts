/**
 * Payment provider abstraction. A provider only KICKS OFF a charge (STK push); the real confirmation
 * arrives later at the idempotent webhook (PurchaseService.handleStkCallback). Demo providers are
 * `simulated` and the service self-delivers their callback.
 */

export interface PurchaseInit {
  purchaseId: string;
  amountKes: number; // M-Pesa charges in KES (fee priced in USD, converted at USD_KES_RATE)
  phone: string; // 2547XXXXXXXX
  accountRef: string; // ≤12 chars
}

/** Normalized STK callback (provider-agnostic). */
export interface StkCallback {
  checkoutRequestId: string;
  resultCode: number;
  resultDesc: string;
  amount?: number;
  mpesaReceipt?: string;
  phone?: string;
}

export interface PaymentProvider {
  readonly name: string;
  readonly simulated: boolean; // true → PurchaseService self-delivers the callback
  initiatePurchase(input: PurchaseInit): Promise<{ providerRef: string; customerMessage: string }>;
}

/** Parse a Daraja STK callback envelope into the normalized shape (null if not a valid STK callback). */
export function parseDarajaStkCallback(body: unknown): StkCallback | null {
  const cb = (body as { Body?: { stkCallback?: Record<string, unknown> } })?.Body?.stkCallback;
  if (!cb || typeof cb.CheckoutRequestID !== 'string') return null;
  const items = ((cb.CallbackMetadata as { Item?: { Name: string; Value: unknown }[] })?.Item ?? []) as { Name: string; Value: unknown }[];
  const pick = (name: string) => items.find((i) => i.Name === name)?.Value;
  return {
    checkoutRequestId: cb.CheckoutRequestID,
    resultCode: Number(cb.ResultCode ?? 1),
    resultDesc: String(cb.ResultDesc ?? ''),
    amount: pick('Amount') as number | undefined,
    mpesaReceipt: pick('MpesaReceiptNumber') as string | undefined,
    phone: pick('PhoneNumber') as string | undefined,
  };
}
