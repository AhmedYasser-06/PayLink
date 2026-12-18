import { Decimal } from 'decimal.js';
import { DataSource, EntityManager, QueryRunner, TransactionCommitEvent } from 'typeorm';
import type { Payment } from '../modules/payments/domain/payment';
import { PaymentStatus } from '../modules/payments/domain/payment-status';
import { DomainEvent, InProcessEventBus } from './domain-events';
import { PaymentOutcomePublisher, queuePaymentOutcome } from './payment-outcome-events';

function payment(status: PaymentStatus, failureReason: string | null = null): Payment {
  return {
    reference: 'PL-1',
    beneficiaryAccountId: 'cust-1',
    billerId: 'bil-1',
    amount: new Decimal('350.00'),
    serviceFee: new Decimal('2.50'),
    failureReason,
    lifecycle: { status },
  } as unknown as Payment;
}

// Publishing runs after afterTransactionCommit returns.
const settle = () => new Promise((resolve) => setImmediate(resolve));

describe('payment outcome events', () => {
  let runner: QueryRunner;
  let manager: EntityManager;
  let published: DomainEvent[];
  let publisher: PaymentOutcomePublisher;

  beforeEach(() => {
    runner = { data: {} } as QueryRunner;
    manager = { queryRunner: runner } as unknown as EntityManager;
    const dataSource = {
      query: () => Promise.resolve([{ name: 'ElectroCo' }]),
    } as unknown as DataSource;
    const bus = new InProcessEventBus();
    published = [];
    bus.subscribe('payment.completed', (e) => void published.push(e));
    bus.subscribe('payment.failed', (e) => void published.push(e));
    bus.subscribe('payment.processing', (e) => void published.push(e));
    publisher = new PaymentOutcomePublisher(dataSource, bus);
  });

  it('publishes nothing until the transaction commits', async () => {
    await queuePaymentOutcome(manager, payment(PaymentStatus.Completed));

    expect(published).toHaveLength(0);
    await publisher.afterTransactionCommit({ queryRunner: runner } as TransactionCommitEvent);
    await settle();
    expect(published).toEqual([
      expect.objectContaining({
        type: 'payment.completed',
        paymentId: 'PL-1',
        customerId: 'cust-1',
        billerName: 'ElectroCo',
        total: '352.50',
      }),
    ]);
  });

  it('tells the customer that an Unknown payment is being processed', async () => {
    await queuePaymentOutcome(manager, payment(PaymentStatus.Unknown));
    await publisher.afterTransactionCommit({ queryRunner: runner } as TransactionCommitEvent);
    await settle();

    expect(published).toEqual([
      expect.objectContaining({ type: 'payment.processing', total: '352.50' }),
    ]);
  });

  it('sends a refunded payment as failed with its reason, once', async () => {
    await queuePaymentOutcome(manager, payment(PaymentStatus.Refunded, 'Bill already paid'));
    await publisher.afterTransactionCommit({ queryRunner: runner } as TransactionCommitEvent);
    await publisher.afterTransactionCommit({ queryRunner: runner } as TransactionCommitEvent);
    await settle();

    expect(published).toEqual([
      expect.objectContaining({ type: 'payment.failed', reason: 'Bill already paid' }),
    ]);
  });

  // Found by the load test: all connections waited for each other.
  it('lets the transaction finish while the database is busy', async () => {
    const busy = new PaymentOutcomePublisher(
      { query: () => new Promise(() => {}) } as unknown as DataSource,
      new InProcessEventBus(),
    );
    await queuePaymentOutcome(manager, payment(PaymentStatus.Completed));

    await expect(
      busy.afterTransactionCommit({ queryRunner: runner } as TransactionCommitEvent),
    ).resolves.toBeUndefined();
  });
});
