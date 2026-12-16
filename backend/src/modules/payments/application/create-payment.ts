import { isDeepStrictEqual } from 'node:util';
import { EntityManager, QueryFailedError } from 'typeorm';
import { IdempotencyConflictError } from '../domain/idempotency-conflict.error';
import { Payment } from '../domain/payment';
import { PaymentRepository } from '../infrastructure/payment.repository';

export async function createPayment(
  manager: EntityManager,
  payment: Payment,
): Promise<{ payment: Payment; created: boolean }> {
  try {
    // Inside an outer transaction this is a savepoint, so a duplicate key does
    // not abort the caller's transaction.
    await manager.transaction(async (transaction) => {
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
    return { payment, created: true };
  } catch (error) {
    if (
      !(error instanceof QueryFailedError) ||
      (error.driverError as { constraint?: string }).constraint !==
        'uq_payments_initiator_idempotency_key'
    ) {
      throw error;
    }
    const existing = await new PaymentRepository(manager).findByIdempotencyKey(
      payment.initiatorAccountId,
      payment.idempotencyKey,
    );
    if (!existing) {
      throw error;
    }
    if (
      existing.beneficiaryAccountId !== payment.beneficiaryAccountId ||
      existing.billerId !== payment.billerId ||
      existing.serviceId !== payment.serviceId ||
      !existing.amount.equals(payment.amount) ||
      !isDeepStrictEqual(existing.billInputs, payment.billInputs)
    ) {
      throw new IdempotencyConflictError(payment.idempotencyKey);
    }
    return { payment: existing, created: false };
  }
}
