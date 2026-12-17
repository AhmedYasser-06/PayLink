import { randomUUID } from 'node:crypto';
import { setTimeout as sleep } from 'node:timers/promises';
import { INestApplication, Module } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { Decimal } from 'decimal.js';
import { DataSource, EntityManager } from 'typeorm';
import { createTestDatabase } from '../../../test/test-database';
import { ACCOUNTS_AUDIT } from '../../accounts-wallet/accounts-audit.port';
import { AccountsWalletModule } from '../../accounts-wallet/accounts-wallet.module';
import { AuditModule } from '../../audit/audit.module';
import { SettingsModule } from '../../settings/settings.module';
import { SettingsService } from '../../settings/settings.service';
import { FeeRuleEntity } from '../fees/infrastructure/fee-rule.entity';
import { PaymentFollowUpService } from './application/payment-follow-up.service';
import {
  AUDIT,
  BILLER,
  BILLER_INTERACTIONS,
  BillerResponse,
} from './application/payment-ports';
import { Payment } from './domain/payment';
import { PaymentsModule } from './payments.module';
import { PaymentResponse } from './presentation/payment.dto';

// The hard cases of the brief that concern payments, and the account and wallet
// API, over HTTP. Real: Nest, PostgreSQL, login, accounts, wallet, fraud checks
// and settings. Fake: biller, interaction log and audit records.
const url = process.env.TEST_DATABASE_URL;
const describeWithDatabase = url ? describe : describe.skip;

interface User {
  id: string;
  token: string;
}

describeWithDatabase('Payments with the real accounts and wallet', () => {
  const passcode = 'a long passcode';
  const submitPayment = jest.fn<Promise<BillerResponse>, [Payment]>();
  const addCallback = jest.fn().mockResolvedValue(undefined);
  let database: Awaited<ReturnType<typeof createTestDatabase>>;
  let app: INestApplication;
  let baseUrl: string;
  let settings: SettingsService;
  let admin: User;
  let incomeAuditFails = false;

  beforeAll(async () => {
    database = await createTestDatabase(url!, true);
    await database.dataSource.manager.insert(FeeRuleEntity, {
      serviceId: database.ids.service,
      ruleType: 'FIXED',
      fixedAmount: new Decimal('2.50'),
    });
    const addAudit = async (manager: EntityManager) => {
      const id = randomUUID();
      await manager.query(`INSERT INTO audit_records VALUES ($1)`, [id]);
      return id;
    };
    const providers = [
      { provide: DataSource, useValue: database.dataSource },
      { provide: BILLER, useValue: { submitPayment } },
      { provide: BILLER_INTERACTIONS, useValue: { addCallback } },
      { provide: ACCOUNTS_AUDIT, useValue: { record: addAudit } },
      {
        provide: AUDIT,
        useValue: {
          recordFeeIncome: (manager: EntityManager) => {
            if (incomeAuditFails) {
              throw new Error('Audit is down');
            }
            return addAudit(manager);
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

    Object.assign(process.env, {
      ADMIN_EMAIL: 'admin@test.local',
      ADMIN_PASSCODE: passcode,
      ADMIN_PHONE: '+201000000000',
    });
    const accounts = AccountsWalletModule.register([OtherModules]);
    app = await NestFactory.create(
      PaymentsModule.register([OtherModules, accounts]),
      { logger: false },
    );
    // 10 seconds, 10 times faster.
    settings = app.get(SettingsService, { strict: false });
    settings.set('billerTimeoutSeconds', 1, 'test');
    await app.listen(0, '127.0.0.1');
    baseUrl = await app.getUrl();
    admin = { id: '', token: await login('admin@test.local') };
  });
  afterAll(async () => {
    delete process.env.ADMIN_EMAIL;
    delete process.env.ADMIN_PASSCODE;
    delete process.env.ADMIN_PHONE;
    await app?.close();
    await database?.drop();
  });
  beforeEach(() => {
    incomeAuditFails = false;
    addCallback.mockClear();
    submitPayment.mockReset();
    submitPayment.mockResolvedValue({
      outcome: 'CONFIRMED',
      billerReference: 'B-1',
    });
  });

  async function call(
    method: string,
    path: string,
    user: User | null,
    body?: object,
    headers: Record<string, string> = {},
  ) {
    const response = await fetch(`${baseUrl}${path}`, {
      method,
      headers: {
        'content-type': 'application/json',
        ...(user ? { authorization: `Bearer ${user.token}` } : {}),
        ...headers,
      },
      body: body && JSON.stringify(body),
    });
    const text = await response.text();
    return { status: response.status, body: text ? JSON.parse(text) : null };
  }

  async function login(email: string): Promise<string> {
    const response = await call('POST', '/accounts/login', null, {
      email,
      passcode,
    });
    expect(response.status).toBe(200);
    return response.body.token;
  }

  async function createUser(
    role: 'customer' | 'agent' | 'support',
    balance?: string,
  ): Promise<User> {
    const email = `${randomUUID()}@test.local`;
    const account = { fullName: 'Test', phoneNumber: '01000000000', email };
    const created =
      role === 'customer'
        ? await call('POST', '/accounts', null, { ...account, passcode })
        : await call('POST', '/accounts/managed', admin, {
            ...account,
            passcode,
            role,
          });
    expect(created.status).toBe(201);
    const user = { id: created.body.id, token: await login(email) };
    if (balance) {
      const topUp = { amount: balance, cardLast4: '1234' };
      expect((await call('POST', '/wallet/top-ups', user, topUp)).status).toBe(
        204,
      );
    }
    return user;
  }

  async function balance(user: User) {
    const { available, held } = (await call('GET', '/wallet', user)).body;
    return { available, held };
  }

  const payRaw = (
    user: User,
    amount = '350.00',
    key: string = randomUUID(),
    beneficiaryAccountId = user.id,
  ) =>
    call(
      'POST',
      '/payments',
      user,
      {
        beneficiaryAccountId,
        billerId: database.ids.biller,
        serviceId: database.ids.service,
        billInputs: { meterNumber: '123' },
        amount,
        confirmedTotal: new Decimal(amount).plus('2.50').toFixed(2),
      },
      { 'idempotency-key': key },
    );
  async function pay(
    ...args: Parameters<typeof payRaw>
  ): Promise<PaymentResponse> {
    const response = await payRaw(...args);
    expect(response.status).toBe(200);
    return response.body;
  }

  describe('hard cases', () => {
    it('case 1: the same request twice gives one payment and one charge', async () => {
      const user = await createUser('customer', '1000.00');
      const key = randomUUID();
      const [first, second] = await Promise.all([
        pay(user, '350.00', key),
        pay(user, '350.00', key),
      ]);
      const third = await pay(user, '350.00', key);

      expect(second.reference).toBe(first.reference);
      expect(third).toMatchObject({
        reference: first.reference,
        status: 'Completed',
      });
      expect(submitPayment).toHaveBeenCalledTimes(1);
      expect(await balance(user)).toEqual({ available: '647.50', held: '0.00' });
    });

    it('case 1: a rollback and a repeated confirmation still charge once', async () => {
      const user = await createUser('customer', '1000.00');
      const key = randomUUID();
      incomeAuditFails = true;
      expect((await payRaw(user, '350.00', key)).status).toBe(500);
      expect(await balance(user)).toEqual({
        available: '647.50',
        held: '352.50',
      });

      incomeAuditFails = false;
      // Another hold, which must not pay for the first payment.
      submitPayment.mockResolvedValue({ outcome: 'NO_RESPONSE' });
      await pay(user, '100.00');
      const { reference } = await pay(user, '350.00', key);
      const followUp = app.get(PaymentFollowUpService, { strict: false });
      const callback = {
        billerId: database.ids.biller,
        paymentReference: reference,
        response: { outcome: 'CONFIRMED', billerReference: 'B-1' },
      } as const;
      await followUp.handleCallback(callback);
      await followUp.handleCallback(callback);

      expect(await balance(user)).toEqual({
        available: '545.00',
        held: '102.50',
      });
    });

    it('case 2: an answer after 12 seconds leaves it Unknown with money held', async () => {
      submitPayment.mockImplementation(async () => {
        await sleep(1200);
        return { outcome: 'CONFIRMED', billerReference: 'B-1' };
      });
      const user = await createUser('customer', '1000.00');

      expect((await pay(user)).status).toBe('Unknown');
      await sleep(400);
      expect(await balance(user)).toEqual({
        available: '647.50',
        held: '352.50',
      });
    });

    it('case 3: a refusal releases the hold and keeps the reason', async () => {
      submitPayment.mockResolvedValue({
        outcome: 'REFUSED',
        reason: 'Amount is above the bill',
      });
      const user = await createUser('customer', '1000.00');

      expect(await pay(user)).toMatchObject({
        status: 'Refunded',
        failureReason: 'Amount is above the bill',
      });
      expect(await balance(user)).toEqual({
        available: '1000.00',
        held: '0.00',
      });
    });

    it('case 4: two payments with money for one give one success', async () => {
      const user = await createUser('customer', '500.00');
      const results = await Promise.all([pay(user), pay(user)]);

      expect(results.map((result) => result.status).sort()).toEqual([
        'Completed',
        'Rejected',
      ]);
      expect(await balance(user)).toEqual({ available: '147.50', held: '0.00' });
    });

    it('case 6: a repeated success callback completes the payment once', async () => {
      submitPayment.mockResolvedValue({
        outcome: 'ACCEPTED',
        billerReference: 'T-1',
      });
      const user = await createUser('customer', '1000.00');
      const { reference } = await pay(user);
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

      expect(await balance(user)).toEqual({ available: '647.50', held: '0.00' });
      expect(
        addCallback.mock.calls.map(([, , result]) => result.isDuplicate),
      ).toEqual([false, true]);
    });
  });

  it('takes the fee from fee_rules, not from the settings', async () => {
    settings.set('electricityFee', '9.99', 'test');
    const user = await createUser('customer', '1000.00');

    expect((await pay(user)).serviceFee).toBe('2.50');
  });

  it('pays an agent commission from a payment for a customer', async () => {
    const agent = await createUser('agent', '1000.00');
    const customer = await createUser('customer');
    const payment = await pay(agent, '350.00', randomUUID(), customer.id);

    expect(payment.status).toBe('Completed');
    expect(await balance(agent)).toEqual({ available: '648.50', held: '0.00' });
  });

  describe('limits', () => {
    it('raises the daily limit when an admin verifies the customer', async () => {
      const user = await createUser('customer', '9000.00');
      expect(await pay(user, '4998.00')).toMatchObject({
        status: 'Rejected',
        failureReason: 'Daily spend limit exceeded',
      });

      await call('POST', `/accounts/${user.id}/verify`, admin);
      expect((await pay(user, '4998.00')).status).toBe('Completed');
    });

    it('lets only one of two payments at once use the rest of the limit', async () => {
      const user = await createUser('customer', '9000.00');
      const results = await Promise.all([
        pay(user, '3000.00'),
        pay(user, '3000.00'),
      ]);

      expect(results.map((result) => result.status).sort()).toEqual([
        'Completed',
        'Rejected',
      ]);
    });

    it('starts a new day at midnight in Egypt', async () => {
      const user = await createUser('customer', '9000.00');
      await pay(user, '4000.00');
      // 23:59 yesterday in Cairo is still the same day in UTC.
      await database.dataSource.query(
        `UPDATE payments SET created_at =
           date_trunc('day', now(), 'Africa/Cairo') - interval '1 minute'
         WHERE initiator_account_id = $1`,
        [user.id],
      );
      expect((await pay(user, '4000.00')).status).toBe('Completed');
    });

    it('blocks the account for 10 minutes at the sixth payment in a minute', async () => {
      const user = await createUser('customer', '1000.00');
      for (let i = 0; i < 5; i += 1) {
        expect((await pay(user, '10.00')).status).toBe('Completed');
      }
      expect((await pay(user, '10.00')).status).toBe('Rejected');
      expect((await payRaw(user, '10.00')).status).toBe(403);

      const [{ minutes }] = await database.dataSource.query(
        `SELECT round(extract(epoch FROM blocked_until - now()) / 60)::int
           AS minutes FROM accounts WHERE account_id = $1`,
        [user.id],
      );
      expect(minutes).toBe(10);
    });
  });

  describe('accounts and login', () => {
    const account = () => ({
      fullName: 'Sara',
      phoneNumber: '01000000000',
      email: `${randomUUID()}@test.local`,
      passcode,
    });

    it('registers a basic customer with an empty wallet and hides the hash', async () => {
      const input = account();
      const created = await call('POST', '/accounts', null, input);
      expect(created.body).toEqual({
        id: expect.any(String),
        role: 'customer',
        fullName: 'Sara',
        email: input.email,
        verificationLevel: 'basic',
      });
      const user = { id: created.body.id, token: await login(input.email) };
      expect(await balance(user)).toEqual({ available: '0.00', held: '0.00' });
      // The same email in other letters is the same account.
      const again = { ...input, email: input.email.toUpperCase() };
      expect((await call('POST', '/accounts', null, again)).status).toBe(409);
    });

    it.each([{ passcode: '1234567' }, { passcode: undefined }, { email: 'x' }])(
      'refuses to register with %j',
      async (fields) => {
        const input = { ...account(), ...fields };
        expect((await call('POST', '/accounts', null, input)).status).toBe(400);
      },
    );

    it('gives the same answer for a wrong passcode and an unknown email', async () => {
      const input = account();
      await call('POST', '/accounts', null, input);
      const answers = await Promise.all(
        [input.email, 'nobody@test.local'].map((email) =>
          call('POST', '/accounts/login', null, {
            email,
            passcode: 'wrong passcode',
          }),
        ),
      );
      expect(answers[0].status).toBe(401);
      expect(answers[0].body).toEqual(answers[1].body);
    });

    it('refuses a missing, unknown or expired token', async () => {
      const user = await createUser('customer');
      expect((await call('GET', '/wallet', null)).status).toBe(401);
      const unknown = { id: '', token: 'unknown' };
      expect((await call('GET', '/wallet', unknown)).status).toBe(401);

      await database.dataSource.query(
        `UPDATE sessions SET expires_at = now() WHERE account_id = $1`,
        [user.id],
      );
      expect((await call('GET', '/wallet', user)).status).toBe(401);
    });

    it('lets only the right role manage accounts', async () => {
      const customer = await createUser('customer');
      const support = await createUser('support');
      const path = `/accounts/${customer.id}`;
      const managed = { ...account(), role: 'agent' };

      const attempts = await Promise.all([
        call('POST', '/accounts/managed', support, managed),
        call('POST', `${path}/verify`, support),
        call('POST', `${path}/block`, customer, { reason: 'x' }),
        call('POST', `${path}/top-ups`, customer, { amount: '5.00' }),
        call('GET', '/wallet', support),
      ]);
      expect(attempts.map((attempt) => attempt.status)).toEqual(
        Array(5).fill(403),
      );
      const asAdmin = { ...account(), role: 'admin' };
      expect(
        (await call('POST', '/accounts/managed', admin, asAdmin)).status,
      ).toBe(400);
    });

    it('stops a blocked account immediately until it is unblocked', async () => {
      const user = await createUser('customer', '100.00');
      const support = await createUser('support');
      const reason = { reason: 'Reported card' };

      await call('POST', `/accounts/${user.id}/block`, support, reason);
      expect((await call('GET', '/wallet', user)).status).toBe(403);

      await call('POST', `/accounts/${user.id}/unblock`, support, reason);
      expect((await call('GET', '/wallet', user)).status).toBe(200);
    });

    it('tops up a customer with cash without changing the agent wallet', async () => {
      const agent = await createUser('agent', '50.00');
      const customer = await createUser('customer');
      const path = `/accounts/${customer.id}/top-ups`;

      expect((await call('POST', path, agent, { amount: '20.10' })).status).toBe(
        204,
      );
      expect((await call('POST', path, agent, { amount: '0' })).status).toBe(
        400,
      );
      expect((await balance(customer)).available).toBe('20.10');
      expect((await balance(agent)).available).toBe('50.00');
    });
  });

  it('links every ledger entry to its own audit record', async () => {
    const [{ entries, audits }] = await database.dataSource.query(
      `SELECT count(*)::int AS entries, count(DISTINCT audit_id)::int AS audits
       FROM ledger_entries`,
    );
    expect(entries).toBeGreaterThan(20);
    expect(audits).toBe(entries);
  });
});
