import { Decimal } from 'decimal.js';
import { jest } from '@jest/globals';
import type { Payment } from '../../payments/domain/payment';
import { BillerAdapterFactory } from './biller-adapter.factory';
import { BillerRouter } from './biller-router';

// Hard case 8: a new biller needs only its integration and configuration.
// Here the new biller reuses an existing protocol, so it needs only a
// database row (its adapter key) and a URL. Payments is not changed: it calls
// the same BillerRouter for every biller.
describe('hard case 8: adding a biller', () => {
  afterEach(() => jest.restoreAllMocks());

  it('sends payments for a new biller through configuration only', async () => {
    process.env.ELECTROCO_SECRET = 'test-secret';
    const calls: string[] = [];
    jest.spyOn(globalThis, 'fetch').mockImplementation(async (url) => {
      calls.push(url as string);
      return new Response('{"result":"SUCCESS","txn_id":"N-1"}');
    });
    // The configuration: one URL per adapter key.
    const factory = new BillerAdapterFactory({
      electroco: 'http://new-power-company',
      aquaco: 'http://aqua',
      topupnet: 'http://topup',
    });
    // The rows of the billers table, as an admin would add them.
    const billers: Record<string, string> = {
      'existing-biller': 'aquaco',
      'new-biller': 'electroco',
    };
    const router = new BillerRouter(factory, async (id) => billers[id]);

    const response = await router.submitPayment({
      reference: 'PL-1',
      billerId: 'new-biller',
      amount: new Decimal('100'),
      billInputs: { meterNumber: 'M1' },
    } as unknown as Payment);

    expect(response).toEqual({ outcome: 'CONFIRMED', billerReference: 'N-1' });
    expect(calls).toEqual(['http://new-power-company/v2/payments']);
  });
});
