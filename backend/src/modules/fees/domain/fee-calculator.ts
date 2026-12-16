import { Decimal } from 'decimal.js';
import { FeeRules, ServiceType } from './fee-rule';
import { createFeeStrategy } from './fee-strategy';

export class FeeCalculator {
  constructor(private readonly rules: FeeRules) {}

  calculate(
    serviceType: ServiceType,
    amount: Decimal,
  ): { fee: Decimal; total: Decimal } {
    const fee = createFeeStrategy(this.rules[serviceType]).calculateFee(amount);
    return { fee, total: amount.plus(fee) };
  }
}
