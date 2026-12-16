import { Decimal } from 'decimal.js';
import { FeeCalculator } from './fee-calculator';
import { ServiceType } from './fee-rule';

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
  calculator: FeeCalculator,
  promotions: Promotion[],
  payment: {
    billerId: string;
    serviceType: ServiceType;
    amount: Decimal;
    at: Date;
  },
): { fee: Decimal; total: Decimal } {
  const { billerId, serviceType, amount, at } = payment;
  if (promotions.some((p) => isPromotionActive(p, billerId, at))) {
    return { fee: new Decimal(0), total: amount };
  }
  return calculator.calculate(serviceType, amount);
}
