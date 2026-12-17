import { Decimal } from 'decimal.js';
import { calculateFee } from './fee-calculator';
import { FeeRule } from './fee-rule';

export interface Promotion {
  billerId: string;
  startAt: Date;
  endAt: Date;
}

// Both ends are inclusive.
export function isPromotionActive(
  promotion: Promotion,
  billerId: string,
  at: Date,
): boolean {
  return (
    promotion.billerId === billerId &&
    promotion.startAt <= at &&
    at <= promotion.endAt
  );
}

export function calculateEffectiveFee(
  rule: FeeRule,
  promotions: Promotion[],
  payment: { billerId: string; amount: Decimal; at: Date },
): { fee: Decimal; total: Decimal } {
  const { billerId, amount, at } = payment;
  if (promotions.some((p) => isPromotionActive(p, billerId, at))) {
    return { fee: new Decimal(0), total: amount };
  }
  return calculateFee(rule, amount);
}
