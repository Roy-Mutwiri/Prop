import { describe, it, expect } from 'vitest';
import { parseDarajaStkCallback } from './provider';

describe('Daraja STK callback envelope parser', () => {
  it('parses a successful callback with metadata', () => {
    const body = {
      Body: {
        stkCallback: {
          MerchantRequestID: 'm1',
          CheckoutRequestID: 'ws_CO_123',
          ResultCode: 0,
          ResultDesc: 'The service request is processed successfully.',
          CallbackMetadata: {
            Item: [
              { Name: 'Amount', Value: 70200 },
              { Name: 'MpesaReceiptReceiptWrong', Value: 'X' },
              { Name: 'MpesaReceiptNumber', Value: 'QGR7ABC123' },
              { Name: 'PhoneNumber', Value: 254712345678 },
            ],
          },
        },
      },
    };
    const cb = parseDarajaStkCallback(body);
    expect(cb).not.toBeNull();
    expect(cb!.checkoutRequestId).toBe('ws_CO_123');
    expect(cb!.resultCode).toBe(0);
    expect(cb!.amount).toBe(70200);
    expect(cb!.mpesaReceipt).toBe('QGR7ABC123');
    expect(cb!.phone).toBe(254712345678);
  });

  it('parses a failed/cancelled callback (no metadata)', () => {
    const body = { Body: { stkCallback: { CheckoutRequestID: 'ws_CO_9', ResultCode: 1032, ResultDesc: 'Request cancelled by user' } } };
    const cb = parseDarajaStkCallback(body);
    expect(cb!.resultCode).toBe(1032);
    expect(cb!.mpesaReceipt).toBeUndefined();
  });

  it('returns null for a non-STK body', () => {
    expect(parseDarajaStkCallback({})).toBeNull();
    expect(parseDarajaStkCallback({ Body: { stkCallback: {} } })).toBeNull();
    expect(parseDarajaStkCallback(null)).toBeNull();
  });
});
