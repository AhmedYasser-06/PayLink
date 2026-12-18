import { Logger } from '@nestjs/common';
import {
  DataSource,
  EntityManager,
  EntitySubscriberInterface,
  TransactionCommitEvent,
} from 'typeorm';
import type { Payment } from '../modules/payments/domain/payment';
import { PaymentStatus } from '../modules/payments/domain/payment-status';
import { DomainEvent, EventBus } from './domain-events';

const QUEUE = 'paymentOutcomes';

// Called by PaymentService in the transaction that completes or refunds a payment. It only
// remembers the payment, so it cannot fail the payment; PaymentOutcomePublisher sends the
// event after the commit, so a rolled-back payment never sends an SMS.
export function queuePaymentOutcome(manager: EntityManager, payment: Payment): Promise<void> {
  const runner = manager.queryRunner;
  if (runner) {
    ((runner.data[QUEUE] as Payment[] | undefined) ??= []).push(payment);
  }
  return Promise.resolve();
}

export class PaymentOutcomePublisher implements EntitySubscriberInterface {
  private readonly logger = new Logger(PaymentOutcomePublisher.name);

  constructor(
    private readonly dataSource: DataSource,
    private readonly bus: EventBus,
  ) {}

  afterTransactionCommit({ queryRunner }: TransactionCommitEvent): Promise<void> {
    const payments = (queryRunner.data[QUEUE] ?? []) as Payment[];
    delete queryRunner.data[QUEUE];
    // Not awaited: the transaction still holds its connection here, and the
    // biller lookup needs another one. Under load every connection would wait
    // for a free one, and the whole app would hang.
    void this.publish(payments);
    return Promise.resolve();
  }

  private async publish(payments: Payment[]): Promise<void> {
    for (const payment of payments) {
      // The payment is already saved; nothing here may fail the request.
      try {
        await this.bus.publish(toEvent(payment, await this.billerName(payment.billerId)));
      } catch (error) {
        this.logger.error(`Could not publish the outcome of ${payment.reference}: ${String(error)}`);
      }
    }
  }

  private async billerName(billerId: string): Promise<string> {
    const [row] = (await this.dataSource
      .query(`SELECT name FROM billers WHERE biller_id = $1`, [billerId])
      .catch(() => [])) as { name?: string }[];
    return row?.name ?? 'the biller';
  }
}

function toEvent(payment: Payment, billerName: string): DomainEvent {
  const base = {
    paymentId: payment.reference,
    customerId: payment.beneficiaryAccountId,
    billerName,
    total: payment.amount.plus(payment.serviceFee).toFixed(2),
    occurredAt: new Date().toISOString(),
  };
  if (payment.lifecycle.status === PaymentStatus.Unknown) {
    return { type: 'payment.processing', ...base };
  }
  return payment.lifecycle.status === PaymentStatus.Completed
    ? {
        type: 'payment.completed',
        ...base,
        amount: payment.amount.toFixed(2),
        fee: payment.serviceFee.toFixed(2),
      }
    : { type: 'payment.failed', ...base, reason: payment.failureReason ?? 'Refused by the biller' };
}
