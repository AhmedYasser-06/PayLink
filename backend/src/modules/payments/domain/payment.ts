import { isDeepStrictEqual } from 'node:util';
import { Decimal } from 'decimal.js';
import { PaymentLifecycle } from './payment-lifecycle';
import { PaymentStatus } from './payment-status';

export interface Payment {
  readonly id: string;
  readonly reference: string;
  readonly initiatorAccountId: string;
  readonly beneficiaryAccountId: string;
  readonly fundingWalletId: string;
  readonly serviceId: string;
  readonly billerId: string;
  readonly idempotencyKey: string;
  readonly billInputs: Record<string, string>;
  readonly amount: Decimal;
  readonly serviceFee: Decimal;
  // Captured at initiation; later setting changes do not affect it.
  readonly commissionRate: Decimal;
  readonly createdAt: Date;
  readonly lifecycle: PaymentLifecycle;
  billerReference: string | null;
  // Why the payment was rejected or failed.
  failureReason: string | null;
  updatedAt: Date;
  sentAt: Date | null;
  acceptedAt: Date | null;
  callbackDeadline: Date | null;
  unknownAt: Date | null;
}

// What the payer asked for, without the values the server calculates.
export type PaymentRequestData = Pick<
  Payment,
  'beneficiaryAccountId' | 'billerId' | 'serviceId' | 'billInputs' | 'amount'
>;

export function isSameRequest(
  a: PaymentRequestData,
  b: PaymentRequestData,
): boolean {
  return (
    a.beneficiaryAccountId === b.beneficiaryAccountId &&
    a.billerId === b.billerId &&
    a.serviceId === b.serviceId &&
    a.amount.equals(b.amount) &&
    isDeepStrictEqual(a.billInputs, b.billInputs)
  );
}

export interface PaymentStatusChange {
  paymentId: string;
  transitionNo: number;
  // Null only for the first record, when the payment becomes Initiated.
  previousStatus: PaymentStatus | null;
  newStatus: PaymentStatus;
  changedAt: Date;
  reason: string;
}
