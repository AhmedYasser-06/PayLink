import { Decimal } from 'decimal.js';
import type { AccountRole } from '../../../accounts-wallet/accounts-wallet.types';
import { PaymentStatus } from '../../payments/domain/payment-status';

export interface CommissionablePayment {
  status: PaymentStatus;
  initiatorRole: AccountRole;
  serviceFee: Decimal;
  // The rate captured when the payment was initiated, not the current setting.
  commissionRate: Decimal;
}

export function calculateCommission(payment: CommissionablePayment): Decimal {
  if (
    payment.status !== PaymentStatus.Completed ||
    payment.initiatorRole !== 'agent'
  ) {
    return new Decimal(0);
  }
  return payment.serviceFee
    .times(payment.commissionRate)
    .toDecimalPlaces(2, Decimal.ROUND_HALF_UP);
}

export function shouldRecordCommission(commission: Decimal): boolean {
  return commission.gt(0);
}
