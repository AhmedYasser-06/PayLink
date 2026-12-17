import { INestApplication, Module } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { Decimal } from 'decimal.js';
import { PaymentService } from '../application/payment.service';
import { IdempotencyConflictError } from '../domain/idempotency-conflict.error';
import { Payment } from '../domain/payment';
import { PaymentLifecycle } from '../domain/payment-lifecycle';
import { PaymentTotalChangedError } from '../domain/payment-request.error';
import { PaymentStatus } from '../domain/payment-status';
import { PaymentController } from './payment.controller';

// Real HTTP requests; the service and the login are fakes.
const service = { payBill: jest.fn(), getPayment: jest.fn() };

@Module({
  controllers: [PaymentController],
  providers: [{ provide: PaymentService, useValue: service }],
})
class TestModule {}

describe('PaymentController', () => {
  const account = '11111111-1111-4111-8111-111111111111';
  const payment = {
    reference: 'PL-1',
    amount: new Decimal('350'),
    serviceFee: new Decimal('2.5'),
    failureReason: null,
    createdAt: new Date('2026-12-17T10:00:00Z'),
    lifecycle: new PaymentLifecycle(PaymentStatus.Completed),
  } as Payment;
  const body = {
    beneficiaryAccountId: account,
    billerId: account,
    serviceId: account,
    billInputs: { meterNumber: '123' },
    amount: '350.00',
    confirmedTotal: '352.50',
  };
  let app: INestApplication;
  let url: string;

  beforeAll(async () => {
    app = await NestFactory.create(TestModule, { logger: false });
    app.use(
      (
        request: { headers: Record<string, string>; account?: object },
        _response: unknown,
        next: () => void,
      ) => {
        if (request.headers['x-test-account']) {
          request.account = { id: request.headers['x-test-account'] };
        }
        next();
      },
    );
    await app.listen(0, '127.0.0.1');
    url = `${await app.getUrl()}/payments`;
  });
  afterAll(() => app.close());
  beforeEach(() => {
    service.payBill.mockReset().mockResolvedValue(payment);
    service.getPayment.mockReset().mockResolvedValue(payment);
  });

  const post = (json: object, headers: Record<string, string> = {}) =>
    fetch(url, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        'idempotency-key': 'key-1',
        'x-test-account': account,
        ...headers,
      },
      body: JSON.stringify(json),
    });

  it('pays for the logged-in account and returns exact amounts', async () => {
    const response = await post({ ...body, initiatorAccountId: 'someone' });

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({
      reference: 'PL-1',
      status: 'Completed',
      amount: '350.00',
      serviceFee: '2.50',
      total: '352.50',
      failureReason: null,
      createdAt: '2026-12-17T10:00:00.000Z',
    });
    expect(service.payBill).toHaveBeenCalledWith(
      expect.objectContaining({
        initiatorAccountId: account,
        idempotencyKey: 'key-1',
      }),
    );
  });

  it('refuses a request without a login', async () => {
    expect((await post(body, { 'x-test-account': '' })).status).toBe(401);
    expect((await fetch(`${url}/PL-1`)).status).toBe(401);
  });

  it.each<[string, object, Record<string, string>]>([
    ['amount as a number', { amount: 350 }, {}],
    ['three decimals', { amount: '350.001' }, {}],
    ['invalid ID', { billerId: 'abc' }, {}],
    ['invalid inputs', { billInputs: { meterNumber: 5 } }, {}],
    ['missing key', {}, { 'idempotency-key': '' }],
  ])('refuses invalid data: %s', async (_name, fields, headers) => {
    expect((await post({ ...body, ...fields }, headers)).status).toBe(400);
    expect(service.payBill).not.toHaveBeenCalled();
  });

  it('returns the new total when it must be confirmed', async () => {
    service.payBill.mockRejectedValue(
      new PaymentTotalChangedError(new Decimal('352.5')),
    );
    const response = await post(body);

    expect(response.status).toBe(409);
    expect(await response.json()).toMatchObject({
      code: 'TOTAL_CHANGED',
      newTotal: '352.50',
    });
  });

  it('reports a reused key', async () => {
    service.payBill.mockRejectedValue(new IdempotencyConflictError('key-1'));
    const response = await post(body);

    expect(response.status).toBe(409);
    expect(await response.json()).toMatchObject({
      code: 'IDEMPOTENCY_CONFLICT',
    });
  });

  it('returns a payment, or 404 when it is not visible', async () => {
    const headers = { 'x-test-account': account };
    expect((await fetch(`${url}/PL-1`, { headers })).status).toBe(200);

    service.getPayment.mockResolvedValue(null);
    expect((await fetch(`${url}/PL-2`, { headers })).status).toBe(404);
  });
});
