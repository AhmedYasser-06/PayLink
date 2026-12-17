import { Decimal } from 'decimal.js';
import { PaymentCheckContext, PaymentFraudPipeline } from './payment-checks';

describe('PaymentFraudPipeline', () => {
  const d = (value: string) => new Decimal(value);
  const evaluate = (overrides: Partial<PaymentCheckContext>) =>
    new PaymentFraudPipeline().evaluate({
      isBlocked: false,
      hasHigherLimit: false,
      billAmount: d('100'),
      serviceFee: d('2.50'),
      spentToday: d('0'),
      recentPayments: 1,
      rules: {
        dailyLimitBasic: d('5000'),
        dailyLimitVerified: d('30000'),
        singlePaymentMin: d('5'),
        singlePaymentMax: d('10000'),
        velocityMaxPayments: 5,
        velocityWindowSeconds: 60,
      },
      ...overrides,
    });

  it.each<[string, Partial<PaymentCheckContext>]>([
    ['the smallest bill', { billAmount: d('5') }],
    ['the largest bill', { billAmount: d('10000'), hasHigherLimit: true }],
    ['exactly the basic daily limit', { spentToday: d('4897.50') }],
    [
      'exactly the higher daily limit',
      { spentToday: d('29897.50'), hasHigherLimit: true },
    ],
    ['the fifth payment in a minute', { recentPayments: 5 }],
  ])('allows %s', (_name, context) => {
    expect(evaluate(context)).toEqual({ allowed: true });
  });

  it.each<[string, Partial<PaymentCheckContext>, string]>([
    ['a blocked account', { isBlocked: true }, 'Account is currently blocked'],
    [
      'a bill below the minimum',
      { billAmount: d('4.99') },
      'Bill amount must be between 5.00 and 10000.00 EGP',
    ],
    [
      'a bill above the maximum',
      { billAmount: d('10000.01'), hasHigherLimit: true },
      'Bill amount must be between 5.00 and 10000.00 EGP',
    ],
    [
      'a fee that passes the daily limit',
      { spentToday: d('4897.51') },
      'Daily spend limit exceeded',
    ],
  ])('refuses %s without blocking', (_name, context, reason) => {
    expect(evaluate(context)).toEqual({ allowed: false, reason });
  });

  it('blocks the account at the sixth payment in a minute', () => {
    expect(evaluate({ recentPayments: 6 })).toMatchObject({
      allowed: false,
      blockAccount: true,
    });
  });
});
