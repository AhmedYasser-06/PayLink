import { Decimal } from 'decimal.js';
import { Payment } from '../domain/payment';
import { PaymentLifecycle } from '../domain/payment-lifecycle';
import { PaymentStatus } from '../domain/payment-status';
import { toPayment, toPaymentRow } from './payment.repository';

function payment(status: PaymentStatus): Payment {
  const at = new Date('2026-12-16T10:00:00.000Z');
  return {
    id: 'payment-1',
    reference: 'PL-1',
    initiatorAccountId: 'agent-1',
    beneficiaryAccountId: 'customer-1',
    fundingWalletId: 'wallet-1',
    serviceId: 'service-1',
    billerId: 'biller-1',
    idempotencyKey: 'key-1',
    billInputs: { meterNumber: '123' },
    amount: new Decimal('350.00'),
    serviceFee: new Decimal('2.50'),
    commissionRate: new Decimal('0.4'),
    createdAt: at,
    lifecycle: new PaymentLifecycle(status),
    billerReference: null,
    failureReason: null,
    updatedAt: at,
    sentAt: null,
    acceptedAt: null,
    callbackDeadline: null,
    unknownAt: null,
  };
}

describe('payment mapping', () => {
  it.each(Object.values(PaymentStatus))(
    'saves and restores a payment in %s',
    (status) => {
      const original = payment(status);
      const row = toPaymentRow(original);
      expect(row.status).toBe(status);

      const restored = toPayment({
        ...row,
        totalAmount: new Decimal('352.50'),
      });
      expect(restored).toEqual(original);
      expect(restored.lifecycle.status).toBe(status);
    },
  );
});
