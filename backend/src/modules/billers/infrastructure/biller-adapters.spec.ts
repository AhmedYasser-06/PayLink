import { Decimal } from 'decimal.js';
import { jest } from '@jest/globals';
import type { Payment } from '../../payments/domain/payment';
import { BillerAdapterFactory } from './biller-adapter.factory';
import { BillerRouter } from './biller-router';

process.env.ELECTROCO_SECRET = 'test-secret';

const factory = new BillerAdapterFactory({
  electroco: 'http://electro',
  aquaco: 'http://aqua',
  topupnet: 'http://topup',
});

const payment = {
  reference: 'PL-1',
  billerId: 'b1',
  amount: new Decimal('350'),
  billInputs: {
    meterNumber: 'M1',
    customerNumber: 'C<1>',
    phoneNumber: '0100',
  },
} as unknown as Payment;

function answer(body: string, status = 200) {
  return jest
    .spyOn(globalThis, 'fetch')
    .mockImplementation(async () => new Response(body, { status }));
}

afterEach(() => jest.restoreAllMocks());

describe('biller adapters', () => {
  it.each([
    ['electroco', '{"result":"SUCCESS","txn_id":"R"}', 'CONFIRMED'],
    ['aquaco', '<Result><Code>00</Code><Receipt>R</Receipt></Result>', 'CONFIRMED'],
    ['topupnet', '{"status":"accepted","requestId":"R"}', 'ACCEPTED'],
  ])('%s submits and queries a payment', async (key, body, outcome) => {
    answer(body);
    const router = new BillerRouter(factory, async () => key);

    for (const response of [
      await router.submitPayment(payment),
      await router.queryPayment(payment),
    ]) {
      expect(response).toEqual({ outcome, billerReference: 'R' });
    }
  });

  it.each(['electroco', 'aquaco', 'topupnet'])(
    '%s treats a server error as no response',
    async (key) => {
      answer('down', 500);
      await expect(factory.create(key).submitPayment(payment)).resolves.toEqual(
        { outcome: 'NO_RESPONSE' },
      );
    },
  );

  it('sends the amount with two decimals and escapes XML', async () => {
    const fetchMock = answer('<Result><Code>00</Code></Result>');
    await factory.create('aquaco').submitPayment(payment);

    const body = fetchMock.mock.calls[0][1]!.body as string;
    expect(body).toContain('<Value>350.00</Value>');
    expect(body).toContain('<CustomerNo>C&lt;1&gt;</CustomerNo>');
  });

  it('sends ElectroCo a signed request in piasters', async () => {
    const fetchMock = answer('{"result":"SUCCESS"}');
    await factory.create('electroco').submitPayment(payment);

    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe('http://electro/v2/payments');
    expect(JSON.parse(init!.body as string).amount_piasters).toBe(35000);
    expect(init!.headers).toHaveProperty(
      'X-Signature',
      expect.stringMatching(/^[0-9a-f]{64}$/),
    );
  });

  it('reads the amount due', async () => {
    answer('{"due_piasters":35000}');
    const bill = await factory.create('electroco').inquire({ meterNumber: 'M1' });
    expect(bill!.amountDue.toFixed(2)).toBe('350.00');

    answer('<Result><AmountDue>80.50</AmountDue></Result>');
    const water = await factory
      .create('aquaco')
      .inquire({ customerNumber: 'C1' });
    expect(water!.amountDue.toFixed(2)).toBe('80.50');

    await expect(factory.create('topupnet').inquire({})).resolves.toBeNull();
  });

  it('rejects a biller with no adapter', () => {
    expect(() => factory.create('netco')).toThrow('No adapter configured');
  });
});
