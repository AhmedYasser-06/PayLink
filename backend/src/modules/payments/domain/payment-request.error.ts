import { Decimal } from 'decimal.js';

export class InvalidPaymentAmountError extends Error {
  constructor() {
    super('Amount must be positive, with at most two decimal places');
    this.name = 'InvalidPaymentAmountError';
  }
}

export class PaymentNotAllowedError extends Error {
  constructor() {
    super('Customers pay for themselves; agents pay for customers');
    this.name = 'PaymentNotAllowedError';
  }
}

// The payer must confirm the new total, for example after a promotion ended.
export class PaymentTotalChangedError extends Error {
  constructor(readonly newTotal: Decimal) {
    super(`The total is now ${newTotal.toFixed(2)} EGP and must be confirmed`);
    this.name = 'PaymentTotalChangedError';
  }
}
