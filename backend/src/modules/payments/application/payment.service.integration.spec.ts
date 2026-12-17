import { randomUUID } from 'node:crypto';
import { Decimal } from 'decimal.js';
import { EntityManager } from 'typeorm';
import { createTestDatabase } from '../../../../test/test-database';
import type { AccountRole } from '../../../accounts-wallet/accounts-wallet.types';
import { CommissionEntity } from '../../fees/infrastructure/commission.entity';
import { FeeIncomeEntity } from '../../fees/infrastructure/fee-income.entity';
import { FeeRuleEntity } from '../../fees/infrastructure/fee-rule.entity';
import { PromotionEntity } from '../../fees/infrastructure/promotion.entity';
import { IdempotencyConflictError } from '../domain/idempotency-conflict.error';
import { Payment } from '../domain/payment';
import {
  InvalidPaymentAmountError,
  PaymentNotAllowedError,
  PaymentTotalChangedError,
} from '../domain/payment-request.error';
import { PaymentEntity } from '../infrastructure/payment.entity';
import { PaymentRepository } from '../infrastructure/payment.repository';
import { PaymentFollowUpService } from './payment-follow-up.service';
import {
  BillerCallback,
  BillerInteractionPort,
  BillerPort,
  BillerResponse,
  SettingsPort,
} from './payment-ports';
import { PayBillRequest, PaymentService } from './payment.service';

// Needs a disposable PostgreSQL database; see test/test-database.ts.
// The wallet, biller, interaction log, audit and settings are fakes. The fake wallet writes to
// the stand-in ledger table, so rollbacks are real, but it is not the team's
// wallet: these tests do not prove that a real wallet is charged once.
const url = process.env.TEST_DATABASE_URL;
const describeWithDatabase = url ? describe : describe.skip;

describeWithDatabase('PaymentService on PostgreSQL, with fake modules', () => {
  let database: Awaited<ReturnType<typeof createTestDatabase>>;
  let manager: EntityManager;
  let service: PaymentService;
  let followUp: PaymentFollowUpService;

  // Changed by individual tests.
  let role: AccountRole;
  let beneficiaryRole: AccountRole;
  let checkResult: string | null;
  let hasFunds: boolean;
  let auditFails: boolean;
  const submitPayment = jest.fn<Promise<BillerResponse>, [Payment]>();
  // Records the status of each payment the customer is told about.
  const told: string[] = [];
  const onOutcome = async (_manager: EntityManager, payment: Payment) => {
    told.push(`${payment.reference} ${payment.lifecycle.status}`);
  };
  const queryPayment = jest.fn<Promise<BillerResponse>, [Payment]>();
  const biller: BillerPort = { submitPayment, queryPayment };
  const settings: SettingsPort = {
    getPaymentSettings: async () => ({
      commissionRate: new Decimal('0.4'),
      callbackTimeoutMinutes: 15,
      billerTimeoutSeconds: 0.2,
      statusQueryMinutes: [1, 5, 15],
    }),
  };
  const interactions: BillerInteractionPort = {
    countStatusQueries: (transaction, paymentId) =>
      transaction
        .query(
          `SELECT count(*)::int AS n FROM biller_interactions
           WHERE payment_id = $1 AND retry_no IS NOT NULL`,
          [paymentId],
        )
        .then((rows: { n: number }[]) => rows[0].n),
    addStatusQuery: (transaction, payment, retryNo) =>
      transaction.query(
        `INSERT INTO biller_interactions (payment_id, retry_no, outcome)
         VALUES ($1, $2, 'NO_RESPONSE')`,
        [payment.id, retryNo],
      ),
    saveStatusAnswer: (transaction, paymentId, retryNo, response) =>
      transaction.query(
        `UPDATE biller_interactions SET outcome = $3
         WHERE payment_id = $1 AND retry_no = $2`,
        [paymentId, retryNo, response.outcome],
      ),
    addCallback: (transaction, callback, result) =>
      transaction.query(
        `INSERT INTO biller_interactions
           (payment_id, payment_reference, outcome, is_duplicate, error)
         VALUES ($1, $2, $3, $4, $5)`,
        [
          result.paymentId,
          callback.paymentReference,
          callback.response.outcome,
          result.isDuplicate,
          result.correlationError,
        ],
      ),
  };

  async function addEntry(
    transaction: EntityManager,
    paymentId: string,
    type: string,
    amount: Decimal,
  ): Promise<string> {
    const id = randomUUID();
    await transaction.query(
      `INSERT INTO ledger_entries VALUES ($1, $2, $3, $4)`,
      [id, paymentId, type, amount.toFixed(2)],
    );
    return id;
  }
  const total = (payment: Payment) => payment.amount.plus(payment.serviceFee);

  beforeAll(async () => {
    database = await createTestDatabase(url!);
    manager = database.dataSource.manager;
    await manager.query(`ALTER TABLE ledger_entries
      ADD payment_id uuid, ADD type text, ADD amount numeric(19,2)`);
    await manager.query(`CREATE TABLE biller_interactions (
      payment_id uuid, payment_reference text, retry_no integer,
      outcome text, is_duplicate boolean, error text,
      UNIQUE (payment_id, retry_no))`);
    await manager.insert(FeeRuleEntity, {
      serviceId: database.ids.service,
      ruleType: 'FIXED',
      fixedAmount: new Decimal('2.50'),
    });
    service = new PaymentService(
      manager,
      {
        getAccount: async (_manager, id) =>
          id === database.ids.account
            ? { role, walletId: database.ids.wallet }
            : { role: beneficiaryRole, walletId: database.ids.otherWallet },
        checkPayment: async () => checkResult,
        hold: async (transaction, payment) => {
          if (hasFunds) {
            await addEntry(transaction, payment.id, 'HOLD', total(payment));
          }
          return hasFunds;
        },
        capture: async (transaction, payment) => {
          await addEntry(transaction, payment.id, 'CAPTURE', total(payment));
        },
        release: async (transaction, payment) => {
          await addEntry(transaction, payment.id, 'RELEASE', total(payment));
        },
        creditCommission: (transaction, paymentId, _agent, amount) =>
          addEntry(transaction, paymentId, 'COMMISSION', amount),
      },
      biller,
      {
        recordFeeIncome: async (transaction) => {
          if (auditFails) {
            throw new Error('Audit is down');
          }
          const id = randomUUID();
          await transaction.query(`INSERT INTO audit_records VALUES ($1)`, [
            id,
          ]);
          return id;
        },
      },
      settings,
      onOutcome,
    );
    followUp = new PaymentFollowUpService(
      manager,
      service,
      biller,
      interactions,
      settings,
    );
  });
  afterAll(() => database?.drop());

  beforeEach(() => {
    role = 'customer';
    beneficiaryRole = 'customer';
    checkResult = null;
    hasFunds = true;
    auditFails = false;
    submitPayment.mockReset();
    queryPayment.mockReset().mockResolvedValue({ outcome: 'NO_RESPONSE' });
    submitPayment.mockResolvedValue({
      outcome: 'CONFIRMED',
      billerReference: 'B-1',
    });
  });

  function request(overrides: Partial<PayBillRequest> = {}): PayBillRequest {
    const { ids } = database;
    return {
      initiatorAccountId: ids.account,
      beneficiaryAccountId: ids.account,
      serviceId: ids.service,
      billerId: ids.biller,
      idempotencyKey: randomUUID(),
      billInputs: { meterNumber: '123' },
      amount: new Decimal('350.00'),
      confirmedTotal: new Decimal('352.50'),
      ...overrides,
    };
  }

  async function ledger(paymentId: string): Promise<string[]> {
    const rows: { type: string; amount: string }[] = await manager.query(
      `SELECT type, amount FROM ledger_entries
       WHERE payment_id = $1 ORDER BY type = 'HOLD' DESC, type`,
      [paymentId],
    );
    return rows.map((row) => `${row.type} ${row.amount}`);
  }

  async function statuses(paymentId: string): Promise<string[]> {
    const history = await new PaymentRepository(manager).findStatusHistory(
      paymentId,
    );
    return history.map((change) => change.newStatus);
  }

  it('completes a confirmed payment and records the fee income', async () => {
    const payment = await service.payBill(request());

    expect(await statuses(payment.id)).toEqual([
      'Initiated',
      'FundsHeld',
      'SentToBiller',
      'Completed',
    ]);
    expect(await ledger(payment.id)).toEqual([
      'HOLD 352.50',
      'CAPTURE 352.50',
    ]);
    const income = await manager.findOneByOrFail(FeeIncomeEntity, {
      paymentId: payment.id,
    });
    expect(income.amount.toFixed(2)).toBe('2.50');
    expect(
      await manager.countBy(CommissionEntity, { paymentId: payment.id }),
    ).toBe(0);
    expect(
      await new PaymentRepository(manager).findByReference(payment.reference),
    ).toEqual(payment);
  });

  it('credits the commission when an agent pays', async () => {
    role = 'agent';
    const payment = await service.payBill(
      request({ beneficiaryAccountId: database.ids.otherAccount }),
    );

    expect(await ledger(payment.id)).toContain('COMMISSION 1.00');
    const commission = await manager.findOneByOrFail(CommissionEntity, {
      paymentId: payment.id,
    });
    expect(commission.amount.toFixed(2)).toBe('1.00');
    expect(commission.agentAccountId).toBe(database.ids.account);
  });

  it.each<[AccountRole, AccountRole]>([
    ['customer', 'customer'],
    ['agent', 'agent'],
    ['support', 'customer'],
  ])('does not let a %s pay for another %s', async (payer, beneficiary) => {
    role = payer;
    beneficiaryRole = beneficiary;

    await expect(
      service.payBill(
        request({ beneficiaryAccountId: database.ids.otherAccount }),
      ),
    ).rejects.toThrow(PaymentNotAllowedError);
    expect(submitPayment).not.toHaveBeenCalled();
  });

  it('releases the held funds when the biller refuses', async () => {
    submitPayment.mockResolvedValue({
      outcome: 'REFUSED',
      reason: 'Meter closed',
    });
    const payment = await service.payBill(request());

    expect(payment.failureReason).toBe('Meter closed');
    expect((await statuses(payment.id)).slice(-2)).toEqual([
      'Failed',
      'Refunded',
    ]);
    expect(await ledger(payment.id)).toEqual([
      'HOLD 352.50',
      'RELEASE 352.50',
    ]);
  });

  it.each<[string, () => void]>([
    [
      'does not answer',
      () => submitPayment.mockResolvedValue({ outcome: 'NO_RESPONSE' }),
    ],
    [
      'cannot be reached',
      () => submitPayment.mockRejectedValue(new Error('ECONNRESET')),
    ],
    [
      'takes longer than the limit',
      () => submitPayment.mockReturnValue(new Promise(() => {})),
    ],
  ])('keeps the funds held when the biller %s', async (_name, arrange) => {
    arrange();
    const payment = await service.payBill(request());

    expect(payment.lifecycle.status).toBe('Unknown');
    expect(payment.unknownAt).not.toBeNull();
    expect(await ledger(payment.id)).toEqual(['HOLD 352.50']);
    expect(told).toContain(`${payment.reference} Unknown`);
  });

  it('waits for the callback when the biller only accepts', async () => {
    submitPayment.mockResolvedValue({
      outcome: 'ACCEPTED',
      billerReference: 'T-1',
    });
    const payment = await service.payBill(request());

    expect(payment.lifecycle.status).toBe('SentToBiller');
    expect(
      payment.callbackDeadline!.getTime() - payment.acceptedAt!.getTime(),
    ).toBe(15 * 60_000);
    expect(await ledger(payment.id)).toEqual(['HOLD 352.50']);
  });

  it.each<[string, () => void]>([
    ['Daily limit exceeded', () => (checkResult = 'Daily limit exceeded')],
    ['Insufficient funds', () => (hasFunds = false)],
  ])('rejects without calling the biller: %s', async (reason, arrange) => {
    arrange();
    const payment = await service.payBill(request());

    expect(payment.lifecycle.status).toBe('Rejected');
    expect(payment.failureReason).toBe(reason);
    expect(await ledger(payment.id)).toEqual([]);
    expect(submitPayment).not.toHaveBeenCalled();
  });

  it('returns the original result to a retry after a promotion ended', async () => {
    const promotion = await manager.save(PromotionEntity, {
      billerId: database.ids.biller,
      startAt: new Date(Date.now() - 60_000),
      endAt: new Date(Date.now() + 60_000),
    });
    const original = request({ confirmedTotal: new Decimal('350.00') });
    const payment = await service.payBill(original);
    await manager.delete(PromotionEntity, { id: promotion.id });

    expect(await service.payBill(original)).toEqual(payment);
    expect(submitPayment).toHaveBeenCalledTimes(1);
    expect(await ledger(payment.id)).toEqual([
      'HOLD 350.00',
      'CAPTURE 350.00',
    ]);
  });

  it('holds and submits once for identical requests at the same time', async () => {
    const same = request();
    const results = await Promise.all(
      Array.from({ length: 5 }, () => service.payBill(same)),
    );

    expect(new Set(results.map((payment) => payment.id)).size).toBe(1);
    expect(submitPayment).toHaveBeenCalledTimes(1);
    expect(await ledger(results[0].id)).toEqual([
      'HOLD 352.50',
      'CAPTURE 352.50',
    ]);
  });

  it('refuses a used key with different data', async () => {
    const original = request();
    await service.payBill(original);

    await expect(
      service.payBill({ ...original, amount: new Decimal('100.00') }),
    ).rejects.toThrow(IdempotencyConflictError);
  });

  it('asks for confirmation, and saves nothing, when the total changed', async () => {
    const changed = request({ confirmedTotal: new Decimal('350.00') });

    await expect(service.payBill(changed)).rejects.toThrow(
      PaymentTotalChangedError,
    );
    expect(
      await manager.countBy(PaymentEntity, {
        idempotencyKey: changed.idempotencyKey,
      }),
    ).toBe(0);
  });

  it.each(['0', '-5', '10.001', 'NaN', 'Infinity'])(
    'refuses the amount %s',
    async (amount) => {
      await expect(
        service.payBill(request({ amount: new Decimal(amount) })),
      ).rejects.toThrow(InvalidPaymentAmountError);
    },
  );

  it('ignores a result that arrives after the final one', async () => {
    const payment = await service.payBill(request());
    const before = await ledger(payment.id);

    const after = await service.applyBillerResponse(payment.id, {
      outcome: 'REFUSED',
      reason: 'Late answer',
    });
    expect(after.lifecycle.status).toBe('Completed');
    expect(await ledger(payment.id)).toEqual(before);
  });

  it('shows a payment only to its payer and beneficiary', async () => {
    const { reference } = await service.payBill(request());

    expect(
      await service.getPayment(reference, database.ids.account),
    ).toMatchObject({ reference });
    expect(
      await service.getPayment(reference, database.ids.otherAccount),
    ).toBeNull();
  });

  it('sends a payment that a crash stopped before sending', async () => {
    const key = await interrupt('FundsHeld');
    expect(await service.recoverInterrupted(soon())).toEqual([]);

    const payment = await find(key);
    expect(payment.lifecycle.status).toBe('Completed');
    expect(submitPayment).toHaveBeenCalledTimes(1);
    expect(await ledger(payment.id)).toEqual([
      'HOLD 352.50',
      'CAPTURE 352.50',
    ]);
  });

  it('never sends again a payment that may have been sent', async () => {
    const key = await interrupt('SentToBiller');
    expect(await service.recoverInterrupted(soon())).toEqual([]);

    const payment = await find(key);
    expect(payment.lifecycle.status).toBe('Unknown');
    expect(submitPayment).toHaveBeenCalledTimes(1);
    expect(await ledger(payment.id)).toEqual(['HOLD 352.50']);
  });

  const soon = () => new Date(Date.now() + 1000);

  async function find(key: string): Promise<Payment> {
    return (await new PaymentRepository(manager).findByIdempotencyKey(
      database.ids.account,
      key,
    ))!;
  }

  // Stops payBill like a crash: before the biller call, or after its answer.
  async function interrupt(at: 'FundsHeld' | 'SentToBiller'): Promise<string> {
    const stopped = request();
    const step = at === 'FundsHeld' ? 'markSent' : 'applyBillerResponse';
    const crash = jest
      .spyOn(service as unknown as Record<typeof step, () => Promise<unknown>>, step)
      .mockRejectedValueOnce(new Error('Crash'));
    await expect(service.payBill(stopped)).rejects.toThrow('Crash');
    crash.mockRestore();
    expect((await find(stopped.idempotencyKey)).lifecycle.status).toBe(at);
    return stopped.idempotencyKey;
  }

  it('undoes the whole completion when one part of it fails', async () => {
    auditFails = true;
    const failing = request();
    await expect(service.payBill(failing)).rejects.toThrow('Audit is down');

    const payment = (await new PaymentRepository(manager).findByIdempotencyKey(
      failing.initiatorAccountId,
      failing.idempotencyKey,
    ))!;
    expect(payment.lifecycle.status).toBe('SentToBiller');
    expect(await ledger(payment.id)).toEqual(['HOLD 352.50']);
  });

  describe('follow-up of payments without a result', () => {
    const refused = { outcome: 'REFUSED', reason: 'Meter closed' } as const;
    const confirmed = {
      outcome: 'CONFIRMED',
      billerReference: 'B-1',
    } as const;

    async function payUnknown(): Promise<Payment> {
      submitPayment.mockResolvedValueOnce({ outcome: 'NO_RESPONSE' });
      return service.payBill(request());
    }
    async function payAccepted(
      overrides: Partial<PayBillRequest> = {},
    ): Promise<Payment> {
      submitPayment.mockResolvedValueOnce({
        outcome: 'ACCEPTED',
        billerReference: null,
      });
      return service.payBill(request(overrides));
    }
    const queryAt = (payment: Payment, minutes: number) =>
      followUp.queryUnknownPayments(
        new Date(payment.unknownAt!.getTime() + minutes * 60_000),
      );
    const queriesFor = ({ id }: Payment) =>
      queryPayment.mock.calls.filter(([payment]) => payment.id === id).length;
    const callback = (
      payment: Payment,
      response: BillerCallback['response'],
    ): BillerCallback => ({
      billerId: payment.billerId,
      paymentReference: payment.reference,
      response,
    });
    const log = ({ reference }: Payment) =>
      manager.query<{ is_duplicate: boolean; error: string | null }[]>(
        `SELECT is_duplicate, error FROM biller_interactions
         WHERE payment_reference = $1 ORDER BY is_duplicate`,
        [reference],
      );
    it('queries after 1, 5 and 15 minutes, then waits for reconciliation', async () => {
      const payment = await payUnknown();
      const counts: number[] = [];
      for (const minutes of [0.9, 1, 1, 4.9, 5, 14.9, 15, 600]) {
        expect(await queryAt(payment, minutes)).toEqual([]);
        counts.push(queriesFor(payment));
      }

      expect(counts).toEqual([0, 1, 1, 1, 2, 2, 3, 3]);
      expect((await statuses(payment.id)).at(-1)).toBe('Unknown');
      // Told once that it is being processed, not again after each query.
      expect(told.filter((line) => line.startsWith(payment.reference))).toEqual(
        [`${payment.reference} Unknown`],
      );
      expect(await ledger(payment.id)).toEqual(['HOLD 352.50']);
    });

    it('completes an Unknown payment that a query confirms', async () => {
      const payment = await payUnknown();
      queryPayment.mockResolvedValue(confirmed);
      await queryAt(payment, 1);
      await queryAt(payment, 5);

      expect(queriesFor(payment)).toBe(1);
      expect((await statuses(payment.id)).slice(-2)).toEqual([
        'Unknown',
        'Completed',
      ]);
      expect(await ledger(payment.id)).toEqual([
        'HOLD 352.50',
        'CAPTURE 352.50',
      ]);
    });

    it('refunds an Unknown payment only when a query confirms the failure', async () => {
      const payment = await payUnknown();
      queryPayment.mockRejectedValue(new Error('ECONNRESET'));
      await queryAt(payment, 1);
      expect(await ledger(payment.id)).toEqual(['HOLD 352.50']);

      queryPayment.mockResolvedValue(refused);
      await queryAt(payment, 5);
      expect((await statuses(payment.id)).slice(-3)).toEqual([
        'Unknown',
        'Failed',
        'Refunded',
      ]);
      expect(await ledger(payment.id)).toEqual([
        'HOLD 352.50',
        'RELEASE 352.50',
      ]);
    });

    it('sends a due query once when two jobs run together', async () => {
      const payment = await payUnknown();
      await Promise.all([queryAt(payment, 1), queryAt(payment, 1)]);

      expect(queriesFor(payment)).toBe(1);
    });

    it('completes once when the same callback arrives five times together', async () => {
      role = 'agent';
      const payment = await payAccepted({
        beneficiaryAccountId: database.ids.otherAccount,
      });
      await Promise.all(
        Array.from({ length: 5 }, () =>
          followUp.handleCallback(callback(payment, confirmed)),
        ),
      );

      expect(await ledger(payment.id)).toEqual([
        'HOLD 352.50',
        'CAPTURE 352.50',
        'COMMISSION 1.00',
      ]);
      expect(
        (await log(payment)).map((entry) => entry.is_duplicate),
      ).toEqual([false, true, true, true, true]);
    });

    it('refunds once when failure callbacks arrive together', async () => {
      const payment = await payAccepted();
      await Promise.all([
        followUp.handleCallback(callback(payment, refused)),
        followUp.handleCallback(callback(payment, refused)),
      ]);

      expect(await ledger(payment.id)).toEqual([
        'HOLD 352.50',
        'RELEASE 352.50',
      ]);
    });

    it('logs a callback that contradicts the final result', async () => {
      const payment = await payAccepted();
      await followUp.handleCallback(callback(payment, confirmed));
      await followUp.handleCallback(callback(payment, refused));

      expect((await statuses(payment.id)).at(-1)).toBe('Completed');
      expect((await log(payment)).map((entry) => entry.error)).toContain(
        'Unexpected for a payment in Completed',
      );
    });

    it('logs a callback from the wrong biller without any effect', async () => {
      const payment = await payAccepted();
      await followUp.handleCallback({
        ...callback(payment, confirmed),
        billerId: randomUUID(),
      });

      expect(await ledger(payment.id)).toEqual(['HOLD 352.50']);
      expect((await log(payment))[0].error).toBe(
        'No such payment for this biller',
      );
    });

    it('completes once when a callback arrives during a query', async () => {
      const payment = await payUnknown();
      queryPayment.mockImplementation(async (queried) => {
        if (queried.id === payment.id) {
          await followUp.handleCallback(callback(payment, confirmed));
        }
        return confirmed;
      });
      expect(await queryAt(payment, 1)).toEqual([]);

      expect(await ledger(payment.id)).toEqual([
        'HOLD 352.50',
        'CAPTURE 352.50',
      ]);
    });

    it('stops waiting for a callback only after its deadline', async () => {
      const payment = await payAccepted();
      await service.recoverInterrupted(soon());
      expect((await statuses(payment.id)).at(-1)).toBe('SentToBiller');

      await manager.update(PaymentEntity, payment.id, {
        acceptedAt: new Date(Date.now() - 16 * 60_000),
        callbackDeadline: new Date(Date.now() - 60_000),
      });
      await service.recoverInterrupted(soon());
      expect((await statuses(payment.id)).at(-1)).toBe('Unknown');
      expect(await ledger(payment.id)).toEqual(['HOLD 352.50']);
    });
  });
});
