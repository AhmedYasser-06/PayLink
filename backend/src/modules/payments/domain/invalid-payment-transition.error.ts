import { PaymentStatus } from './payment-status';

export class InvalidPaymentTransitionError extends Error {
  constructor(
    readonly from: PaymentStatus,
    readonly operation: string,
  ) {
    super(`Payment in status ${from} does not allow ${operation}`);
    this.name = 'InvalidPaymentTransitionError';
  }
}
