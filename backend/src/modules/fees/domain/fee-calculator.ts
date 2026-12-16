import { Decimal } from 'decimal.js';
import { FeeRule } from './fee-rule';
import { createFeeStrategy } from './fee-strategy';

// Takes the rule of one service, because services of the same type may differ.
export function calculateFee(
  rule: FeeRule,
  amount: Decimal,
): { fee: Decimal; total: Decimal } {
  const fee = createFeeStrategy(rule).calculateFee(amount);
  return { fee, total: amount.plus(fee) };
}
