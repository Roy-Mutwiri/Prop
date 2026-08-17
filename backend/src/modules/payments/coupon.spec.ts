import { describe, it, expect } from 'vitest';
import { computeDiscount } from './coupon.service';

describe('coupon discount math', () => {
  it('percent discount of the base', () => {
    expect(computeDiscount('PERCENT', 20, 54000)).toBe(10800); // 20% of $540.00
    expect(computeDiscount('PERCENT', 100, 54000)).toBe(54000); // 100% → free
  });
  it('percent rounds to the nearest minor unit', () => {
    expect(computeDiscount('PERCENT', 15, 3333)).toBe(500); // 499.95 → 500
  });
  it('fixed discount, capped at the base', () => {
    expect(computeDiscount('FIXED', 1000, 54000)).toBe(1000); // $10 off
    expect(computeDiscount('FIXED', 99999, 54000)).toBe(54000); // never exceeds the fee
  });
  it('never negative', () => {
    expect(computeDiscount('FIXED', -500, 54000)).toBe(0);
  });
});
