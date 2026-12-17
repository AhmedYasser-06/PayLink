import { Decimal } from 'decimal.js';
import { EntityManager, IsNull, LessThan, QueryFailedError } from 'typeorm';
import { Payment, PaymentStatusChange } from '../domain/payment';
import { PaymentLifecycle } from '../domain/payment-lifecycle';
import { PaymentStatus } from '../domain/payment-status';
import { PaymentStatusHistoryEntity } from './payment-status-history.entity';
import { PaymentEntity } from './payment.entity';

export function toPaymentRow(
  payment: Payment,
): Omit<PaymentEntity, 'totalAmount'> {
  const { lifecycle, ...fields } = payment;
  return { ...fields, status: lifecycle.status };
}

export function toPayment(row: PaymentEntity): Payment {
  const { status, totalAmount: _generated, ...fields } = row;
  return { ...fields, lifecycle: new PaymentLifecycle(status) };
}

export function isIdempotencyKeyViolation(error: unknown): boolean {
  return (
    error instanceof QueryFailedError &&
    (error.driverError as { constraint?: string }).constraint ===
      'uq_payments_initiator_idempotency_key'
  );
}

// Pass a transaction's EntityManager to take part in that transaction.
export class PaymentRepository {
  constructor(private readonly manager: EntityManager) {}

  async insert(payment: Payment): Promise<void> {
    await this.manager.insert(PaymentEntity, toPaymentRow(payment));
  }

  // Writes only what may change after initiation; money and parties are fixed.
  async update(payment: Payment): Promise<void> {
    const result = await this.manager.update(PaymentEntity, payment.id, {
      status: payment.lifecycle.status,
      billerReference: payment.billerReference,
      failureReason: payment.failureReason,
      updatedAt: payment.updatedAt,
      sentAt: payment.sentAt,
      acceptedAt: payment.acceptedAt,
      callbackDeadline: payment.callbackDeadline,
      unknownAt: payment.unknownAt,
    });
    if (result.affected !== 1) {
      throw new Error(`Payment not found: ${payment.id}`);
    }
  }

  // Locks the row until the transaction ends.
  async findByIdForUpdate(id: string): Promise<Payment | null> {
    const row = await this.manager.findOne(PaymentEntity, {
      where: { id },
      lock: { mode: 'pessimistic_write' },
    });
    return row && toPayment(row);
  }

  async findUnknown(): Promise<Payment[]> {
    const rows = await this.manager.findBy(PaymentEntity, {
      status: PaymentStatus.Unknown,
    });
    return rows.map(toPayment);
  }

  // Held but not sent, sent without any recorded answer, or accepted without a
  // callback in time.
  async findInterrupted(before: Date, now: Date): Promise<Payment[]> {
    const rows = await this.manager.findBy(PaymentEntity, [
      { status: PaymentStatus.FundsHeld, updatedAt: LessThan(before) },
      {
        status: PaymentStatus.SentToBiller,
        acceptedAt: IsNull(),
        sentAt: LessThan(before),
      },
      {
        status: PaymentStatus.SentToBiller,
        callbackDeadline: LessThan(now),
      },
    ]);
    return rows.map(toPayment);
  }

  async findByReference(reference: string): Promise<Payment | null> {
    const row = await this.manager.findOneBy(PaymentEntity, { reference });
    return row && toPayment(row);
  }

  async findByIdempotencyKey(
    initiatorAccountId: string,
    idempotencyKey: string,
  ): Promise<Payment | null> {
    const row = await this.manager.findOneBy(PaymentEntity, {
      initiatorAccountId,
      idempotencyKey,
    });
    return row && toPayment(row);
  }

  // For the daily limit and the velocity rule. The day starts at midnight in
  // Egypt. Rejected and refunded payments count only for the velocity rule.
  async getUsage(
    initiatorAccountId: string,
    now: Date,
    windowSeconds: number,
  ): Promise<{ spentToday: Decimal; recentPayments: number }> {
    const [row] = await this.manager.query<{ spent: string; recent: number }[]>(
      `SELECT
         coalesce(sum(total_amount) FILTER (
           WHERE status IN ('FundsHeld', 'SentToBiller', 'Unknown', 'Completed')
             AND created_at >= day_start), 0) AS spent,
         count(*) FILTER (
           WHERE created_at > $2::timestamptz - make_interval(secs => $3)
         )::int AS recent
       FROM payments, (SELECT date_trunc('day', $2::timestamptz, 'Africa/Cairo')
         AS day_start) AS today
       WHERE initiator_account_id = $1
         AND created_at >= least(
           day_start, $2::timestamptz - make_interval(secs => $3))`,
      [initiatorAccountId, now, windowSeconds],
    );
    return { spentToday: new Decimal(row.spent), recentPayments: row.recent };
  }

  async addStatusChange(change: PaymentStatusChange): Promise<void> {
    await this.manager.insert(PaymentStatusHistoryEntity, change);
  }

  findStatusHistory(paymentId: string): Promise<PaymentStatusChange[]> {
    return this.manager.find(PaymentStatusHistoryEntity, {
      where: { paymentId },
      order: { transitionNo: 'ASC' },
    });
  }
}
