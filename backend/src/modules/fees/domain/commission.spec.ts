import { Decimal } from 'decimal.js';
import { PaymentStatus } from '../../payments/domain/payment-status';
import {
  calculateCommission,
  CommissionablePayment,
  shouldRecordCommission,
} from './commission';

function payment(
  overrides: Partial<CommissionablePayment> = {},
): CommissionablePayment {
  return {
    status: PaymentStatus.Completed,
    initiatorRole: 'agent',
    serviceFee: new Decimal('2.50'),
    commissionRate: new Decimal('0.40'),
    ...overrides,
  };
}

describe('calculateCommission', () => {
  it.each([
    ['2.50', '0.40', '1.00'],
    ['3.00', '0.40', '1.20'],
    ['1.01', '0.40', '0.40'], // 0.404 rounds down
    ['1.04', '0.40', '0.42'], // 0.416 rounds up
    ['0.50', '0.25', '0.13'], // exactly 0.125 rounds half up
  ])('fee %s at rate %s gives %s', (fee, rate, commission) => {
    expect(
      calculateCommission(
        payment({
          serviceFee: new Decimal(fee),
          commissionRate: new Decimal(rate),
        }),
      ),
    ).toEqual(new Decimal(commission));
  });

  it('gives no commission on a customer payment', () => {
    expect(
      calculateCommission(payment({ initiatorRole: 'customer' })),
    ).toEqual(new Decimal(0));
  });

  it.each(
    Object.values(PaymentStatus).filter((s) => s !== PaymentStatus.Completed),
  )('gives no commission while the payment is %s', (status) => {
    expect(calculateCommission(payment({ status }))).toEqual(new Decimal(0));
  });

  it('keeps the rate captured at initiation when the setting changes', () => {
    const settings = { commissionRate: new Decimal('0.40') };
    const existing = payment({ commissionRate: settings.commissionRate });

    settings.commissionRate = new Decimal('0.50');
    const later = payment({ commissionRate: settings.commissionRate });

    expect(calculateCommission(existing)).toEqual(new Decimal('1.00'));
    expect(calculateCommission(later)).toEqual(new Decimal('1.25'));
  });
});

describe('shouldRecordCommission', () => {
  it('records a positive commission', () => {
    expect(shouldRecordCommission(calculateCommission(payment()))).toBe(true);
  });

  it.each(['0', '0.01'])('skips a fee of %s, whose commission is zero', (fee) => {
    const commission = calculateCommission(
      payment({ serviceFee: new Decimal(fee) }),
    );
    expect(commission).toEqual(new Decimal(0));
    expect(shouldRecordCommission(commission)).toBe(false);
  });
});
