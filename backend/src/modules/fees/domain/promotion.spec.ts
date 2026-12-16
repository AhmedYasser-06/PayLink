import { Decimal } from 'decimal.js';
import { FeeCalculator } from './fee-calculator';
import { FeeRule } from './fee-rule';
import { calculateEffectiveFee, Promotion } from './promotion';

const FIXED: FeeRule = { ruleType: 'FIXED', fixedAmount: new Decimal('2.50') };
const calculator = new FeeCalculator({
  ELECTRICITY: FIXED,
  WATER: FIXED,
  MOBILE_TOP_UP: FIXED,
  INTERNET: FIXED,
});

const PROMOTION: Promotion = {
  billerId: 'electro-co',
  startAt: new Date('2026-12-10T00:00:00.000Z'),
  endAt: new Date('2026-12-20T00:00:00.000Z'),
};

function expectFee(
  at: string,
  fee: string,
  total: string,
  billerId = PROMOTION.billerId,
  promotions = [PROMOTION],
): void {
  const amount = new Decimal('100.00');
  expect(
    calculateEffectiveFee(calculator, promotions, {
      billerId,
      serviceType: 'ELECTRICITY',
      amount,
      at: new Date(at),
    }),
  ).toEqual({ fee: new Decimal(fee), total: new Decimal(total) });
  expect(amount).toEqual(new Decimal('100.00'));
}

describe('calculateEffectiveFee', () => {
  it.each([
    ['1 ms before the start', '2026-12-09T23:59:59.999Z', '2.50', '102.50'],
    ['at the exact start', '2026-12-10T00:00:00.000Z', '0', '100.00'],
    ['during the promotion', '2026-12-15T12:00:00.000Z', '0', '100.00'],
    ['at the exact end', '2026-12-20T00:00:00.000Z', '0', '100.00'],
    ['1 ms after the end', '2026-12-20T00:00:00.001Z', '2.50', '102.50'],
  ])('%s (%s): fee %s, total %s', (_case, at, fee, total) => {
    expectFee(at, fee, total);
  });

  it('compares instants, whatever UTC offset they were written with', () => {
    expectFee('2026-12-20T02:00:00.000+02:00', '0', '100.00');
    expectFee('2026-12-20T02:00:00.001+02:00', '2.50', '102.50');
  });

  it('charges other billers the normal fee', () => {
    expectFee('2026-12-15T12:00:00.000Z', '2.50', '102.50', 'aqua-co');
  });

  it('charges the normal fee when there are no promotions', () => {
    expectFee('2026-12-15T12:00:00.000Z', '2.50', '102.50', undefined, []);
  });
});
