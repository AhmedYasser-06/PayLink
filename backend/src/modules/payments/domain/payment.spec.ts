import { Decimal } from 'decimal.js';
import { isSameRequest, PaymentRequestData } from './payment';

const REQUEST: PaymentRequestData = {
  beneficiaryAccountId: 'customer-1',
  billerId: 'biller-1',
  serviceId: 'service-1',
  billInputs: { meterNumber: '123', region: 'Cairo' },
  amount: new Decimal('350.00'),
};

describe('isSameRequest', () => {
  it('ignores input order and trailing zeros in the amount', () => {
    expect(
      isSameRequest(REQUEST, {
        ...REQUEST,
        billInputs: { region: 'Cairo', meterNumber: '123' },
        amount: new Decimal('350'),
      }),
    ).toBe(true);
  });

  it.each<Partial<PaymentRequestData>>([
    { beneficiaryAccountId: 'customer-2' },
    { billerId: 'biller-2' },
    { serviceId: 'service-2' },
    { billInputs: { meterNumber: '123' } },
    { amount: new Decimal('350.01') },
  ])('detects a different value: %j', (change) => {
    expect(isSameRequest(REQUEST, { ...REQUEST, ...change })).toBe(false);
  });
});
