import { randomUUID } from 'node:crypto';
import { Decimal } from 'decimal.js';
import { DataSource, EntityManager } from 'typeorm';
import { createFeeStrategy } from '../modules/fees/domain/fee-strategy';
import { CommissionEntity } from '../modules/fees/infrastructure/commission.entity';
import { DEFAULT_FEE_RULES } from '../modules/fees/infrastructure/default-fee-rules';
import { FeeIncomeEntity } from '../modules/fees/infrastructure/fee-income.entity';
import { FeeRuleEntity } from '../modules/fees/infrastructure/fee-rule.entity';
import { FeeRepository } from '../modules/fees/infrastructure/fee.repository';
import { PromotionEntity } from '../modules/fees/infrastructure/promotion.entity';
import { Payment } from '../modules/payments/domain/payment';
import { PaymentLifecycle } from '../modules/payments/domain/payment-lifecycle';
import { PaymentStatus } from '../modules/payments/domain/payment-status';
import { PaymentStatusHistoryEntity } from '../modules/payments/infrastructure/payment-status-history.entity';
import { PaymentEntity } from '../modules/payments/infrastructure/payment.entity';
import { PaymentRepository } from '../modules/payments/infrastructure/payment.repository';
import { CreatePaymentsAndFees1797440814588 } from './migrations/1797440814588-create-payments-and-fees';
import { CreateCommissions1797440815588 } from './migrations/1797440815588-create-commissions';

const first = new CreatePaymentsAndFees1797440814588();
const second = new CreateCommissions1797440815588();

// Needs a disposable PostgreSQL database. Everything happens in a new schema
// that is dropped at the end. The parent tables are minimal stand-ins for the
// ones the other modules own.
const url = process.env.TEST_DATABASE_URL;
const describeWithDatabase = url ? describe : describe.skip;

describeWithDatabase('persistence on PostgreSQL', () => {
  const schema = `paylink_test_${Date.now()}`;
  const account = randomUUID();
  const wallet = randomUUID();
  const otherAccount = randomUUID();
  const otherWallet = randomUUID();
  const biller = randomUUID();
  const service = randomUUID();
  let dataSource: DataSource;

  beforeAll(async () => {
    dataSource = await new DataSource({
      type: 'postgres',
      url,
      schema,
      extra: { options: `-c search_path=${schema}` },
      entities: [
        PaymentEntity,
        PaymentStatusHistoryEntity,
        FeeRuleEntity,
        PromotionEntity,
        CommissionEntity,
        FeeIncomeEntity,
      ],
    }).initialize();
    await dataSource.query(`
      CREATE SCHEMA ${schema};
      CREATE TABLE accounts (account_id uuid PRIMARY KEY);
      CREATE TABLE wallets (
        wallet_id uuid PRIMARY KEY,
        owner_account_id uuid NOT NULL REFERENCES accounts,
        UNIQUE (wallet_id, owner_account_id));
      CREATE TABLE billers (biller_id uuid PRIMARY KEY);
      CREATE TABLE biller_services (
        service_id uuid PRIMARY KEY,
        biller_id uuid NOT NULL REFERENCES billers,
        UNIQUE (service_id, biller_id));
      CREATE TABLE audit_records (audit_id uuid PRIMARY KEY);
      CREATE TABLE ledger_entries (entry_id uuid PRIMARY KEY);
      INSERT INTO accounts VALUES ('${account}'), ('${otherAccount}');
      INSERT INTO wallets VALUES
        ('${wallet}', '${account}'), ('${otherWallet}', '${otherAccount}');
      INSERT INTO billers VALUES ('${biller}');
      INSERT INTO biller_services VALUES ('${service}', '${biller}')`);
    await first.up(dataSource.createQueryRunner());
    await second.up(dataSource.createQueryRunner());
  });

  afterAll(async () => {
    await dataSource?.query(`DROP SCHEMA IF EXISTS ${schema} CASCADE`);
    await dataSource?.destroy();
  });

  function newPayment(overrides: Partial<Payment> = {}): Payment {
    const at = new Date('2026-12-16T10:00:00.123Z');
    return {
      id: randomUUID(),
      reference: `PL-${randomUUID()}`,
      initiatorAccountId: account,
      beneficiaryAccountId: account,
      fundingWalletId: wallet,
      serviceId: service,
      billerId: biller,
      idempotencyKey: randomUUID(),
      billInputs: { meterNumber: '123' },
      amount: new Decimal('350.03'),
      serviceFee: new Decimal('2.50'),
      commissionRate: new Decimal('0.333333'),
      createdAt: at,
      lifecycle: new PaymentLifecycle(),
      billerReference: null,
      failureReason: null,
      updatedAt: at,
      sentAt: null,
      acceptedAt: null,
      callbackDeadline: null,
      unknownAt: null,
      ...overrides,
    };
  }

  async function save(payment = newPayment()): Promise<Payment> {
    await new PaymentRepository(dataSource.manager).insert(payment);
    return payment;
  }

  const violates = (code: string) => ({ driverError: { code } });
  const UNIQUE = violates('23505');
  const FOREIGN_KEY = violates('23503');
  const CHECK = violates('23514');

  it('loads a payment exactly as it was saved', async () => {
    const payments = new PaymentRepository(dataSource.manager);
    const payment = await save();

    expect(await payments.findByReference(payment.reference)).toEqual(payment);
    expect(
      await payments.findByIdempotencyKey(account, payment.idempotencyKey),
    ).toEqual(payment);
    expect(await payments.findByReference('missing')).toBeNull();

    const row = await dataSource.manager.findOneByOrFail(PaymentEntity, {
      id: payment.id,
    });
    expect(row.totalAmount).toEqual(new Decimal('352.53'));
  });

  it.each(Object.values(PaymentStatus))(
    'restores an updated payment in %s',
    async (status) => {
      const payments = new PaymentRepository(dataSource.manager);
      const payment = await save();
      const changed: Payment = {
        ...payment,
        lifecycle: new PaymentLifecycle(status),
        failureReason: 'reason',
        unknownAt: new Date('2026-12-16T10:00:10.000Z'),
      };

      await payments.update(changed);
      expect(await payments.findByReference(payment.reference)).toEqual(
        changed,
      );
    },
  );

  it('refuses to update a payment that was never saved', async () => {
    await expect(
      new PaymentRepository(dataSource.manager).update(newPayment()),
    ).rejects.toThrow('Payment not found');
  });

  it('allows an idempotency key once per initiating account', async () => {
    const { idempotencyKey } = await save();

    await expect(save(newPayment({ idempotencyKey }))).rejects.toMatchObject(
      UNIQUE,
    );
    await save(
      newPayment({
        idempotencyKey,
        initiatorAccountId: otherAccount,
        fundingWalletId: otherWallet,
      }),
    );
  });

  it('enforces the foreign keys', async () => {
    await expect(
      save(newPayment({ beneficiaryAccountId: randomUUID() })),
    ).rejects.toMatchObject(FOREIGN_KEY);
    await expect(
      save(newPayment({ fundingWalletId: otherWallet })),
    ).rejects.toMatchObject(FOREIGN_KEY);
    await expect(
      save(newPayment({ serviceId: randomUUID() })),
    ).rejects.toMatchObject(FOREIGN_KEY);
  });

  it.each<[string, Partial<Payment>]>([
    ['zero amount', { amount: new Decimal(0) }],
    ['negative fee', { serviceFee: new Decimal(-1) }],
    ['rate above 1', { commissionRate: new Decimal('1.1') }],
    ['blank idempotency key', { idempotencyKey: ' ' }],
    ['accepted without a deadline', { acceptedAt: new Date() }],
  ])('refuses a payment with a %s', async (_case, overrides) => {
    await expect(save(newPayment(overrides))).rejects.toMatchObject(CHECK);
  });

  it('refuses NaN even when the application is bypassed', async () => {
    const { id } = await save();
    for (const column of ['amount', 'service_fee', 'commission_rate']) {
      await expect(
        dataSource.query(
          `UPDATE payments SET ${column} = 'NaN' WHERE payment_id = $1`,
          [id],
        ),
      ).rejects.toMatchObject(CHECK);
    }
  });

  it('keeps ordered history and refuses illegal transitions', async () => {
    const payments = new PaymentRepository(dataSource.manager);
    const { id: paymentId } = await save();
    const change = (
      transitionNo: number,
      previousStatus: PaymentStatus | null,
      newStatus: PaymentStatus,
    ) => ({
      paymentId,
      transitionNo,
      previousStatus,
      newStatus,
      changedAt: new Date('2026-12-16T10:00:00.000Z'),
      reason: 'test',
    });
    const initial = change(1, null, PaymentStatus.Initiated);
    const held = change(2, PaymentStatus.Initiated, PaymentStatus.FundsHeld);

    await payments.addStatusChange(initial);
    await payments.addStatusChange(held);

    await expect(payments.addStatusChange(held)).rejects.toMatchObject(UNIQUE);
    for (const illegal of [
      change(3, PaymentStatus.Unknown, PaymentStatus.Refunded),
      change(3, null, PaymentStatus.FundsHeld),
      change(3, null, PaymentStatus.Initiated),
    ]) {
      await expect(payments.addStatusChange(illegal)).rejects.toMatchObject(
        CHECK,
      );
    }
    expect(await payments.findStatusHistory(paymentId)).toMatchObject([
      initial,
      held,
    ]);
  });

  it('stores one rule per service, with only the columns it needs', async () => {
    const fees = new FeeRepository(dataSource.manager);
    const { manager } = dataSource;

    for (const rule of Object.values(DEFAULT_FEE_RULES)) {
      await manager.insert(FeeRuleEntity, { serviceId: service, ...rule });
      const loaded = await fees.findRule(service);
      expect(loaded).toEqual(rule);
      expect(
        createFeeStrategy(loaded!).calculateFee(new Decimal(67)),
      ).toEqual(createFeeStrategy(rule).calculateFee(new Decimal(67)));
      await expect(
        manager.insert(FeeRuleEntity, { serviceId: service, ...rule }),
      ).rejects.toMatchObject(UNIQUE);
      await manager.delete(FeeRuleEntity, { serviceId: service });
    }
    await expect(
      manager.insert(FeeRuleEntity, {
        serviceId: service,
        ruleType: 'FIXED',
        fixedAmount: new Decimal(1),
        minimumFee: new Decimal(1),
      }),
    ).rejects.toMatchObject(CHECK);
    await expect(
      manager.insert(FeeRuleEntity, {
        serviceId: service,
        ruleType: 'PERCENTAGE',
        percentageRate: new Decimal('0.015'),
      }),
    ).rejects.toMatchObject(CHECK);
  });

  it('loads the promotions of one biller', async () => {
    const promotion = {
      billerId: biller,
      startAt: new Date('2026-12-10T00:00:00.000Z'),
      endAt: new Date('2026-12-20T00:00:00.000Z'),
    };
    await dataSource.manager.insert(PromotionEntity, { ...promotion });

    const fees = new FeeRepository(dataSource.manager);
    expect(await fees.findPromotions(biller)).toMatchObject([promotion]);
    expect(await fees.findPromotions(randomUUID())).toEqual([]);
  });

  it('records commission and income once per payment', async () => {
    const fees = new FeeRepository(dataSource.manager);
    const { id: paymentId } = await save();
    const ids = [randomUUID(), randomUUID()];
    for (const id of ids) {
      await dataSource.query(`INSERT INTO ledger_entries VALUES ($1)`, [id]);
      await dataSource.query(`INSERT INTO audit_records VALUES ($1)`, [id]);
    }
    const commission = (ledgerEntryId: string, amount: string) => ({
      paymentId,
      agentAccountId: account,
      ledgerEntryId,
      rate: new Decimal('0.4'),
      amount: new Decimal(amount),
      creditedAt: new Date(),
    });
    const income = (auditId: string) => ({
      paymentId,
      auditId,
      amount: new Decimal('0'),
      recordedAt: new Date(),
    });

    await expect(
      fees.addCommission(commission(ids[0], '0')),
    ).rejects.toMatchObject(CHECK);
    await fees.addCommission(commission(ids[0], '1.00'));
    await expect(
      fees.addCommission(commission(ids[1], '1.00')),
    ).rejects.toMatchObject(UNIQUE);

    await fees.addFeeIncome(income(ids[0]));
    await expect(fees.addFeeIncome(income(ids[1]))).rejects.toMatchObject(
      UNIQUE,
    );
  });

  it('rolls back with the transaction it was given', async () => {
    const payment = newPayment();
    await expect(
      dataSource.transaction(async (manager: EntityManager) => {
        const payments = new PaymentRepository(manager);
        await payments.insert(payment);
        expect(await payments.findByReference(payment.reference)).toEqual(
          payment,
        );
        throw new Error('undo');
      }),
    ).rejects.toThrow('undo');

    expect(
      await new PaymentRepository(dataSource.manager).findByReference(
        payment.reference,
      ),
    ).toBeNull();
  });

  it('removes its own tables on rollback', async () => {
    await second.down(dataSource.createQueryRunner());
    await first.down(dataSource.createQueryRunner());
    const tables = await dataSource.query(
      `SELECT table_name FROM information_schema.tables
       WHERE table_schema = $1 ORDER BY table_name`,
      [schema],
    );
    expect(tables.map((t: { table_name: string }) => t.table_name)).toEqual([
      'accounts',
      'audit_records',
      'biller_services',
      'billers',
      'ledger_entries',
      'wallets',
    ]);
  });
});
