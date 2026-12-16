import { EntityManager } from 'typeorm';
import { IdempotencyConflictError } from '../domain/idempotency-conflict.error';
import { isSameRequest, Payment } from '../domain/payment';
import {
  isIdempotencyKeyViolation,
  PaymentRepository,
} from '../infrastructure/payment.repository';

// Saves the payment, or returns the one already saved for the same request.
// Continue processing only when created is true.
export async function createPayment(
  manager: EntityManager,
  payment: Payment,
): Promise<{ payment: Payment; created: boolean }> {
  try {
    await insertWithHistory(manager, payment);
    return { payment, created: true };
  } catch (error) {
    if (!isIdempotencyKeyViolation(error)) {
      throw error;
    }
    const existing = await new PaymentRepository(manager).findByIdempotencyKey(
      payment.initiatorAccountId,
      payment.idempotencyKey,
    );
    if (!existing) {
      throw error;
    }
    if (!isSameRequest(existing, payment)) {
      throw new IdempotencyConflictError(payment.idempotencyKey);
    }
    return { payment: existing, created: false };
  }
}

// Inside an outer transaction this is a savepoint, so a duplicate key does not
// abort the caller's transaction.
function insertWithHistory(
  manager: EntityManager,
  payment: Payment,
): Promise<void> {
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
  });
}
