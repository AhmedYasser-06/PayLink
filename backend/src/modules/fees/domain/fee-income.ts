import { Decimal } from 'decimal.js';
import { calculateCommission, CommissionablePayment } from './commission';
import { PaymentStatus } from '../../payments/domain/payment-status';

export interface FeeIncome {
  // The amount stored in fee_income: the full service fee.
  gross: Decimal;
  // What PayLink keeps after the agent commission. Derived, never stored.
  net: Decimal;
}

// Returns null when the payment is not completed, because it earns no income.
export function calculateFeeIncome(
  payment: CommissionablePayment,
): FeeIncome | null {
  if (payment.status !== PaymentStatus.Completed) {
    return null;
  }
  return {
    gross: payment.serviceFee,
    net: payment.serviceFee.minus(calculateCommission(payment)),
  };
}
