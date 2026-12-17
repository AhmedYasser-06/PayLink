import { Decimal } from 'decimal.js';
import { calculateFee } from './fee-calculator';
import { FeeRule, FeeRules, ServiceType } from './fee-rule';

// The approved values from the student brief, section 2.6.
const RULES: FeeRules = {
  ELECTRICITY: { ruleType: 'FIXED', fixedAmount: new Decimal('2.50') },
  WATER: { ruleType: 'FIXED', fixedAmount: new Decimal('2.50') },
  MOBILE_TOP_UP: {
    ruleType: 'PERCENTAGE',
    percentageRate: new Decimal('0.015'),
    minimumFee: new Decimal('1'),
  },
  INTERNET: {
    ruleType: 'TIERED',
    tierThreshold: new Decimal('200'),
    lowerTierFee: new Decimal('2'),
    upperTierFee: new Decimal('4'),
  },
};

// Compares exact Decimal values, so an unrounded fee such as 1.005 fails.
function expectFee(
  service: ServiceType | FeeRule,
  amount: string,
  fee: string,
  total: string,
): void {
  const rule = typeof service === 'string' ? RULES[service] : service;
  expect(calculateFee(rule, new Decimal(amount))).toEqual({
    fee: new Decimal(fee),
    total: new Decimal(total),
  });
}

describe('calculateFee', () => {
  it.each<[ServiceType, string, string, string]>([
    ['ELECTRICITY', '100.00', '2.50', '102.50'],
    ['WATER', '150.00', '2.50', '152.50'],
    ['MOBILE_TOP_UP', '50.00', '1.00', '51.00'],
    ['MOBILE_TOP_UP', '67.00', '1.01', '68.01'],
    ['MOBILE_TOP_UP', '100.00', '1.50', '101.50'],
    ['MOBILE_TOP_UP', '200.00', '3.00', '203.00'],
    ['INTERNET', '199.99', '2.00', '201.99'],
    ['INTERNET', '200.00', '2.00', '202.00'],
    ['INTERNET', '200.01', '4.00', '204.01'],
    ['INTERNET', '300.00', '4.00', '304.00'],
  ])('%s %s: fee %s, total %s', (serviceType, amount, fee, total) => {
    expectFee(serviceType, amount, fee, total);
  });

  it.each([
    ['rounds an exact half up (1.125)', '75.00', '1.13', '76.13'],
    ['rounds below half down (1.5045)', '100.30', '1.50', '101.80'],
    ['rounds above half up (18.5184)', '1234.56', '18.52', '1253.08'],
  ])('percentage fee %s', (_case, amount, fee, total) => {
    expectFee('MOBILE_TOP_UP', amount, fee, total);
  });

  it('charges the percentage once it exceeds the minimum', () => {
    expectFee('MOBILE_TOP_UP', '66.00', '1.00', '67.00'); // 0.99 raised to 1.00
    expectFee('MOBILE_TOP_UP', '68.00', '1.02', '69.02');
  });

  it('is exact where floating point is not', () => {
    expect((67 * 0.015).toFixed(2)).toBe('1.00'); // the wrong fee with numbers
    expectFee('MOBILE_TOP_UP', '67.00', '1.01', '68.01');
  });

  it('lets services of the same type have different rules', () => {
    const electricityServices: Record<string, FeeRule> = {
      'service-a': RULES.ELECTRICITY,
      'service-b': { ruleType: 'FIXED', fixedAmount: new Decimal('3.75') },
      'service-c': RULES.INTERNET,
    };
    expectFee(electricityServices['service-a'], '200.01', '2.50', '202.51');
    expectFee(electricityServices['service-b'], '200.01', '3.75', '203.76');
    expectFee(electricityServices['service-c'], '200.01', '4.00', '204.01');
  });
});
