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
import { BillerResponse } from './payment-ports';
import { PayBillRequest, PaymentService } from './payment.service';

// Needs a disposable PostgreSQL database; see test/test-database.ts.
// The wallet, biller, audit and settings are fakes. The fake wallet writes to
// the stand-in ledger table, so rollbacks are real, but it is not the team's
// wallet: these tests do not prove that a real wallet is charged once.
const url = process.env.TEST_DATABASE_URL;
const describeWithDatabase = url ? describe : describe.skip;

describeWithDatabase('PaymentService on PostgreSQL, with fake modules', () => {
  let database: Awaited<ReturnType<typeof createTestDatabase>>;
  let manager: EntityManager;
  let service: PaymentService;

  // Changed by individual tests.
  let role: AccountRole;
  let beneficiaryRole: AccountRole;
  let checkResult: string | null;
  let hasFunds: boolean;
  let auditFails: boolean;
  const submitPayment = jest.fn<Promise<BillerResponse>, [Payment]>();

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
      { submitPayment },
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
      {
        getPaymentSettings: async () => ({
          commissionRate: new Decimal('0.4'),
          callbackTimeoutMinutes: 15,
        }),
      },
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
  ])('keeps the funds held when the biller %s', async (_name, arrange) => {
    arrange();
    const payment = await service.payBill(request());

    expect(payment.lifecycle.status).toBe('Unknown');
    expect(payment.unknownAt).not.toBeNull();
    expect(await ledger(payment.id)).toEqual(['HOLD 352.50']);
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
    expect(submitPayment).not.toHaveBeenCalled();
    expect(await ledger(payment.id)).toEqual(['HOLD 352.50']);
  });

  const soon = () => new Date(Date.now() + 1000);

  async function find(key: string): Promise<Payment> {
    return (await new PaymentRepository(manager).findByIdempotencyKey(
      database.ids.account,
      key,
    ))!;
  }

  // Stops payBill like a crash: just before, or just after, marking it sent.
  async function interrupt(at: 'FundsHeld' | 'SentToBiller'): Promise<string> {
    const stopped = request();
    const step = at === 'FundsHeld' ? 'markSent' : 'submit';
    const crash = jest
      .spyOn(service as unknown as Record<typeof step, () => unknown>, step)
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
});
