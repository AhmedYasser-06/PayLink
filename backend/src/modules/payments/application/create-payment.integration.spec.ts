import { randomUUID } from 'node:crypto';
import { setTimeout as sleep } from 'node:timers/promises';
import { Decimal } from 'decimal.js';
import { createTestDatabase } from '../../../../test/test-database';
import { IdempotencyConflictError } from '../domain/idempotency-conflict.error';
import { Payment } from '../domain/payment';
import { PaymentLifecycle } from '../domain/payment-lifecycle';
import { PaymentStatus } from '../domain/payment-status';
import { PaymentEntity } from '../infrastructure/payment.entity';
import { PaymentRepository } from '../infrastructure/payment.repository';
import { createPayment } from './create-payment';

// Needs a disposable PostgreSQL database; see test/test-database.ts.
const url = process.env.TEST_DATABASE_URL;
const describeWithDatabase = url ? describe : describe.skip;

describeWithDatabase('createPayment idempotency on PostgreSQL', () => {
  let database: Awaited<ReturnType<typeof createTestDatabase>>;

  beforeAll(async () => {
    database = await createTestDatabase(url!);
  });
  afterAll(() => database?.drop());

  // Every call is a new request: new id, reference and time, like a real retry.
  function request(
    idempotencyKey: string,
    overrides: Partial<Payment> = {},
  ): Payment {
    const { ids } = database;
    const now = new Date();
    return {
      id: randomUUID(),
      reference: `PL-${randomUUID()}`,
      initiatorAccountId: ids.account,
      beneficiaryAccountId: ids.account,
      fundingWalletId: ids.wallet,
      serviceId: ids.service,
      billerId: ids.biller,
      idempotencyKey,
      billInputs: { meterNumber: '123', region: 'Cairo' },
      amount: new Decimal('350.00'),
      serviceFee: new Decimal('2.50'),
      commissionRate: new Decimal('0.4'),
      createdAt: now,
      lifecycle: new PaymentLifecycle(),
      billerReference: null,
      failureReason: null,
      updatedAt: now,
      sentAt: null,
      acceptedAt: null,
      callbackDeadline: null,
      unknownAt: null,
      ...overrides,
    };
  }

  const create = (payment: Payment) =>
    createPayment(database.dataSource.manager, payment);

  async function expectOnlySaved(key: string, original: Payment) {
    const { manager } = database.dataSource;
    expect(await manager.countBy(PaymentEntity, { idempotencyKey: key })).toBe(
      1,
    );
    const payments = new PaymentRepository(manager);
    expect(await payments.findByReference(original.reference)).toEqual(
      original,
    );
    expect(await payments.findStatusHistory(original.id)).toHaveLength(1);
  }

  it('creates one payment, with its first history record, for a new key', async () => {
    const key = randomUUID();
    const payment = request(key);

    expect(await create(payment)).toEqual({ payment, created: true });
    await expectOnlySaved(key, payment);
  });

  it('returns the existing payment for an identical request', async () => {
    const key = randomUUID();
    const original = request(key);
    await create(original);

    expect(await create(request(key))).toEqual({
      payment: original,
      created: false,
    });
    await expectOnlySaved(key, original);
  });

  it('treats equal amounts and reordered inputs as identical', async () => {
    const key = randomUUID();
    const original = request(key);
    await create(original);

    const { created } = await create(
      request(key, {
        amount: new Decimal('350'),
        billInputs: { region: 'Cairo', meterNumber: '123' },
      }),
    );
    expect(created).toBe(false);
  });

  it('ignores values the server calculates, which may change between retries', async () => {
    const key = randomUUID();
    const original = request(key);
    await create(original);

    const { payment, created } = await create(
      request(key, {
        serviceFee: new Decimal('0'),
        commissionRate: new Decimal('0.5'),
      }),
    );
    expect(created).toBe(false);
    expect(payment.serviceFee).toEqual(new Decimal('2.50'));
    expect(payment.commissionRate).toEqual(new Decimal('0.4'));
  });

  it.each<[string, () => Partial<Payment>]>([
    ['amount', () => ({ amount: new Decimal('350.01') })],
    ['service', () => ({ serviceId: database.ids.otherService })],
    [
      'beneficiary',
      () => ({ beneficiaryAccountId: database.ids.otherAccount }),
    ],
    [
      'input value',
      () => ({ billInputs: { meterNumber: '124', region: 'Cairo' } }),
    ],
    ['missing input', () => ({ billInputs: { meterNumber: '123' } })],
    [
      'extra input',
      () => ({
        billInputs: { meterNumber: '123', region: 'Cairo', note: 'x' },
      }),
    ],
  ])('rejects the same key with a different %s', async (_field, changes) => {
    const key = randomUUID();
    const original = request(key);
    await create(original);

    await expect(create(request(key, changes()))).rejects.toThrow(
      IdempotencyConflictError,
    );
    await expectOnlySaved(key, original);
  });

  it('lets different accounts use the same key', async () => {
    const key = randomUUID();
    const { otherAccount, otherWallet } = database.ids;

    const first = await create(request(key));
    const second = await create(
      request(key, {
        initiatorAccountId: otherAccount,
        beneficiaryAccountId: otherAccount,
        fundingWalletId: otherWallet,
      }),
    );
    expect([first.created, second.created]).toEqual([true, true]);
    expect(first.payment.id).not.toBe(second.payment.id);
  });

  it('lets one account make the same payment again with a new key', async () => {
    const first = await create(request(randomUUID()));
    const second = await create(request(randomUUID()));
    expect([first.created, second.created]).toEqual([true, true]);
  });

  it('returns the current status once the payment has moved on', async () => {
    const key = randomUUID();
    const original = request(key);
    await create(original);
    await new PaymentRepository(database.dataSource.manager).update({
      ...original,
      lifecycle: new PaymentLifecycle(PaymentStatus.Completed),
    });

    const { payment, created } = await create(request(key));
    expect(created).toBe(false);
    expect(payment.id).toBe(original.id);
    expect(payment.lifecycle.status).toBe(PaymentStatus.Completed);
  });

  it('finds the payment through a new connection, as after a restart', async () => {
    const key = randomUUID();
    const original = request(key);
    await create(original);

    const restarted = await database.connect();
    try {
      expect(await createPayment(restarted.manager, request(key))).toEqual({
        payment: original,
        created: false,
      });
    } finally {
      await restarted.destroy();
    }
  });

  it('does not mistake another constraint for a duplicate', async () => {
    const original = request(randomUUID());
    await create(original);

    await expect(
      create(request(randomUUID(), { reference: original.reference })),
    ).rejects.toMatchObject({ driverError: { code: '23505' } });
    await expect(
      create(request(randomUUID(), { serviceId: randomUUID() })),
    ).rejects.toMatchObject({ driverError: { code: '23503' } });
  });

  it('leaves the surrounding transaction usable after a duplicate', async () => {
    const key = randomUUID();
    const original = request(key);
    await create(original);
    const another = request(randomUUID());

    await database.dataSource.transaction(async (manager) => {
      const duplicate = await createPayment(manager, request(key));
      expect(duplicate.created).toBe(false);
      await createPayment(manager, another);
    });
    await expectOnlySaved(another.idempotencyKey, another);
  });

  it('runs a fake payment workflow once for two identical requests', async () => {
    const key = randomUUID();
    const fakeWorkflow = jest.fn();
    for (const payment of [request(key), request(key)]) {
      const result = await create(payment);
      if (result.created) {
        fakeWorkflow(result.payment.id);
      }
    }
    expect(fakeWorkflow).toHaveBeenCalledTimes(1);
  });

  describe('concurrent requests', () => {
    // Holds the first request's transaction open until the second request, on
    // its own connection, is blocked by it. Then ends the first transaction.
    async function overlap(
      first: Payment,
      second: Payment,
      end: 'commit' | 'rollback',
    ) {
      const { dataSource } = database;
      const runner = dataSource.createQueryRunner();
      await runner.startTransaction();
      try {
        const [{ pid }] = await runner.query(`SELECT pg_backend_pid() AS pid`);
        await createPayment(runner.manager, first);

        const pending = Promise.allSettled([create(second)]);
        let blocked = 0;
        for (let i = 0; i < 100 && blocked === 0; i++) {
          await sleep(20);
          const waiting = await dataSource.query(
            `SELECT pid FROM pg_stat_activity
             WHERE $1::int = ANY (pg_blocking_pids(pid))`,
            [pid],
          );
          blocked = waiting.length;
        }

        if (end === 'commit') {
          await runner.commitTransaction();
        } else {
          await runner.rollbackTransaction();
        }
        const [outcome] = await pending;
        expect(blocked).toBe(1);
        return outcome;
      } finally {
        if (runner.isTransactionActive) {
          await runner.rollbackTransaction();
        }
        await runner.release();
      }
    }

    it('gives an overlapping identical request the first payment', async () => {
      const key = randomUUID();
      const original = request(key);

      expect(await overlap(original, request(key), 'commit')).toEqual({
        status: 'fulfilled',
        value: { payment: original, created: false },
      });
      await expectOnlySaved(key, original);
    });

    it('rejects an overlapping request with different data', async () => {
      const key = randomUUID();
      const original = request(key);

      const outcome = await overlap(
        original,
        request(key, { amount: new Decimal('10.00') }),
        'commit',
      );
      expect(outcome).toEqual({
        status: 'rejected',
        reason: new IdempotencyConflictError(key),
      });
      await expectOnlySaved(key, original);
    });

    it('creates the payment if the overlapping first request is undone', async () => {
      const key = randomUUID();
      const second = request(key);

      expect(await overlap(request(key), second, 'rollback')).toEqual({
        status: 'fulfilled',
        value: { payment: second, created: true },
      });
      await expectOnlySaved(key, second);
    });

    it('creates one payment for ten simultaneous identical requests', async () => {
      const key = randomUUID();
      const results = await Promise.all(
        Array.from({ length: 10 }, () => create(request(key))),
      );

      const created = results.filter((r) => r.created);
      expect(created).toHaveLength(1);
      expect(new Set(results.map((r) => r.payment.id)).size).toBe(1);
      await expectOnlySaved(key, created[0].payment);
    });
  });
});
