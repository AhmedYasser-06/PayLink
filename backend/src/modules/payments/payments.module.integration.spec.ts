import { randomUUID } from 'node:crypto';
import { setTimeout as sleep } from 'node:timers/promises';
import { INestApplication, Module } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { Decimal } from 'decimal.js';
import { DataSource } from 'typeorm';
import { createTestDatabase } from '../../../test/test-database';
import { AccountStatusService } from '../../accounts-wallet/account-status';
import { Account, Wallet } from '../../accounts-wallet/accounts-wallet.types';
import { PaymentFraudPipeline } from '../../accounts-wallet/payment-checks';
import { WalletLedgerService } from '../../accounts-wallet/wallet-ledger';
import { AuditModule } from '../../audit/audit.module';
import { SettingsModule } from '../../settings/settings.module';
import { SettingsService } from '../../settings/settings.service';
import { FeeRuleEntity } from '../fees/infrastructure/fee-rule.entity';
import { PaymentFollowUpService } from './application/payment-follow-up.service';
import {
  ACCOUNTS_WALLET,
  AccountsWalletPort,
  AUDIT,
  BILLER,
  BILLER_INTERACTIONS,
  BillerResponse,
} from './application/payment-ports';
import { Payment } from './domain/payment';
import { PaymentsModule } from './payments.module';
import { PaymentResponse } from './presentation/payment.dto';

// The hard cases of the brief that concern payments, over HTTP. Real: Nest,
// PostgreSQL, the settings, and the wallet and fraud code of accounts-wallet.
// Fake: login, biller, interaction log and fee income audit. That wallet keeps its data in
// memory, so these tests do not prove one charge after a crash or rollback.
const url = process.env.TEST_DATABASE_URL;
const describeWithDatabase = url ? describe : describe.skip;

describeWithDatabase('PaymentsModule hard cases', () => {
  const ledger = new WalletLedgerService();
  const fraud = new PaymentFraudPipeline(
    ledger,
    new AccountStatusService(ledger),
  );
  const customers = new Map<
    string,
    { account: Account; wallet: Wallet; walletId: string }
  >();
  const customer = (id: string) => customers.get(id)!;
  const move = (
    payment: Payment,
    type: 'hold' | 'capture' | 'release',
  ): void => {
    ledger.recordLedgerEntry({
      walletId: customer(payment.initiatorAccountId).wallet.id,
      type,
      amount: payment.amount.plus(payment.serviceFee).toFixed(2),
      referenceId: payment.reference,
    });
  };
  const wallet: AccountsWalletPort = {
    getAccount: async (_manager, id) => ({
      role: customer(id).account.role,
      walletId: customer(id).walletId,
    }),
    checkPayment: async (_manager, payment) => {
      const payer = customer(payment.initiatorAccountId);
      const result = fraud.evaluate({
        payerAccount: payer.account,
        payerWallet: payer.wallet,
        billAmount: payment.amount.toFixed(2),
        serviceFee: payment.serviceFee.toFixed(2),
      });
      return result.allowed ? null : result.reason!;
    },
    hold: async (_manager, payment) => {
      const { wallet: source } = customer(payment.initiatorAccountId);
      const total = payment.amount.plus(payment.serviceFee);
      if (total.gt(ledger.getWalletBalance(source.id).available)) {
        return false;
      }
      move(payment, 'hold');
      return true;
    },
    capture: async (_manager, payment) => move(payment, 'capture'),
    release: async (_manager, payment) => move(payment, 'release'),
    creditCommission: () => Promise.reject(new Error('No agents here')),
  };

  const submitPayment = jest.fn<Promise<BillerResponse>, [Payment]>();
  const addCallback = jest.fn().mockResolvedValue(undefined);
  let database: Awaited<ReturnType<typeof createTestDatabase>>;
  let app: INestApplication;
  let baseUrl: string;
  let settings: SettingsService;

  beforeAll(async () => {
    database = await createTestDatabase(url!);
    await database.dataSource.manager.insert(FeeRuleEntity, {
      serviceId: database.ids.service,
      ruleType: 'FIXED',
      fixedAmount: new Decimal('2.50'),
    });
    const providers = [
      { provide: DataSource, useValue: database.dataSource },
      { provide: ACCOUNTS_WALLET, useValue: wallet },
      { provide: BILLER, useValue: { submitPayment } },
      { provide: BILLER_INTERACTIONS, useValue: { addCallback } },
      {
        provide: AUDIT,
        useValue: {
          recordFeeIncome: async (manager: DataSource['manager']) => {
            const id = randomUUID();
            await manager.query(`INSERT INTO audit_records VALUES ($1)`, [id]);
            return id;
          },
        },
      },
    ];
    @Module({
      imports: [AuditModule, SettingsModule],
      providers,
      exports: providers.map((p) => p.provide),
    })
    class OtherModules {}

    app = await NestFactory.create(PaymentsModule.register([OtherModules]), {
      logger: false,
    });
    app.use(
      (
        request: { headers: Record<string, string>; account?: object },
        _response: unknown,
        next: () => void,
      ) => {
        request.account = { id: request.headers['x-test-account'] };
        next();
      },
    );
    // 10 seconds, 10 times faster.
    settings = app.get(SettingsService, { strict: false });
    settings.set('billerTimeoutSeconds', 1, 'test');
    await app.listen(0, '127.0.0.1');
    baseUrl = `${await app.getUrl()}/payments`;
  });
  afterAll(async () => {
    await app?.close();
    await database?.drop();
  });
  beforeEach(() => {
    addCallback.mockClear();
    submitPayment.mockReset();
    submitPayment.mockResolvedValue({
      outcome: 'CONFIRMED',
      billerReference: 'B-1',
    });
  });

  async function register(balance: string): Promise<string> {
    const id = randomUUID();
    const walletId = randomUUID();
    await database.dataSource.query(`INSERT INTO accounts VALUES ($1)`, [id]);
    await database.dataSource.query(`INSERT INTO wallets VALUES ($1, $2)`, [
      walletId,
      id,
    ]);
    const registered = ledger.registerCustomer('Test');
    ledger.topUpWallet({
      walletId: registered.wallet.id,
      amount: balance,
      method: 'simulated-card',
      cardLast4: '1234',
    });
    customers.set(id, { ...registered, walletId });
    return id;
  }
  const balance = (id: string) => {
    const { available, held } = ledger.getWalletBalance(customer(id).wallet.id);
    return { available, held };
  };

  async function pay(
    id: string,
    amount = '350.00',
    key: string = randomUUID(),
  ): Promise<PaymentResponse> {
    const response = await fetch(baseUrl, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        'idempotency-key': key,
        'x-test-account': id,
      },
      body: JSON.stringify({
        beneficiaryAccountId: id,
        billerId: database.ids.biller,
        serviceId: database.ids.service,
        billInputs: { meterNumber: '123' },
        amount,
        confirmedTotal: new Decimal(amount).plus('2.50').toFixed(2),
      }),
    });
    expect(response.status).toBe(200);
    return (await response.json()) as PaymentResponse;
  }

  it('case 1: the same request twice gives one payment and one charge', async () => {
    const id = await register('1000.00');
    const key = randomUUID();
    const [first, second] = await Promise.all([
      pay(id, '350.00', key),
      pay(id, '350.00', key),
    ]);
    const third = await pay(id, '350.00', key);

    expect(second.reference).toBe(first.reference);
    expect(third).toMatchObject({
      reference: first.reference,
      status: 'Completed',
    });
    expect(submitPayment).toHaveBeenCalledTimes(1);
    expect(balance(id)).toEqual({ available: '647.50', held: '0.00' });
  });

  it('case 2: an answer after 12 seconds leaves it Unknown with money held', async () => {
    submitPayment.mockImplementation(async () => {
      await sleep(1200);
      return { outcome: 'CONFIRMED', billerReference: 'B-1' };
    });
    const id = await register('1000.00');

    expect((await pay(id)).status).toBe('Unknown');
    await sleep(400);
    expect(balance(id)).toEqual({ available: '647.50', held: '352.50' });
  });

  it('case 3: a refusal releases the hold and keeps the reason', async () => {
    submitPayment.mockResolvedValue({
      outcome: 'REFUSED',
      reason: 'Amount is above the bill',
    });
    const id = await register('1000.00');

    expect(await pay(id)).toMatchObject({
      status: 'Refunded',
      failureReason: 'Amount is above the bill',
    });
    expect(balance(id)).toEqual({ available: '1000.00', held: '0.00' });
  });

  it('case 4: two payments with money for one give one success', async () => {
    const id = await register('500.00');
    const results = await Promise.all([pay(id), pay(id)]);

    expect(results.map((result) => result.status).sort()).toEqual([
      'Completed',
      'Rejected',
    ]);
    expect(balance(id)).toEqual({ available: '147.50', held: '0.00' });
  });

  it('case 6: a repeated success callback completes the payment once', async () => {
    submitPayment.mockResolvedValue({
      outcome: 'ACCEPTED',
      billerReference: 'T-1',
    });
    const id = await register('1000.00');
    const { reference } = await pay(id);
    const callback = {
      billerId: database.ids.biller,
      paymentReference: reference,
      response: { outcome: 'CONFIRMED', billerReference: 'T-1' },
    } as const;
    const followUp = app.get(PaymentFollowUpService, { strict: false });
    await Promise.all([
      followUp.handleCallback(callback),
      followUp.handleCallback(callback),
    ]);

    expect(balance(id)).toEqual({ available: '647.50', held: '0.00' });
    expect(
      addCallback.mock.calls.map(([, , result]) => result.isDuplicate),
    ).toEqual([false, true]);
  });

  it('takes the fee from fee_rules, not from the settings', async () => {
    settings.set('electricityFee', '9.99', 'test');
    const id = await register('1000.00');

    expect((await pay(id)).serviceFee).toBe('2.50');
  });

  it('rejects a payment above the daily limit', async () => {
    const id = await register('9000.00');

    expect(await pay(id, '4998.00')).toMatchObject({
      status: 'Rejected',
      failureReason: 'Daily spend limit exceeded',
    });
    expect(balance(id)).toEqual({ available: '9000.00', held: '0.00' });
  });
});
