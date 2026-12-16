import { EntityManager } from 'typeorm';
import { Payment } from '../domain/payment';
import { PaymentRepository } from '../infrastructure/payment.repository';

// Stub for the failing tests: it saves every request and ignores duplicates.
export function createPayment(
  manager: EntityManager,
  payment: Payment,
): Promise<{ payment: Payment; created: boolean }> {
  return manager.transaction(async (transaction) => {
    const payments = new PaymentRepository(transaction);
    await payments.insert(payment);
    await payments.addStatusChange({
      paymentId: payment.id,
      transitionNo: 1,
      previousStatus: null,
      newStatus: payment.lifecycle.status,
      changedAt: payment.createdAt,
      reason: 'Payment requested',
    });
    return { payment, created: true };
  });
}
