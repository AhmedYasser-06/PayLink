import { Decimal } from 'decimal.js';
import { FeeRule, ServiceType } from '../domain/fee-rule';
import { createFeeStrategy } from '../domain/fee-strategy';
import { DEFAULT_FEE_RULES } from './default-fee-rules';
import { FeeRuleEntity } from './fee-rule.entity';
import { toFeeRule } from './fee.repository';

// A row as PostgreSQL returns it: unused columns are null.
function row(rule: FeeRule): FeeRuleEntity {
  return {
    id: 'rule-1',
    serviceId: 'service-1',
    fixedAmount: null,
    percentageRate: null,
    minimumFee: null,
    tierThreshold: null,
    lowerTierFee: null,
    upperTierFee: null,
    ...rule,
  };
}

describe('fee rule mapping', () => {
  it.each<[ServiceType, string, string]>([
    ['ELECTRICITY', '100.00', '2.50'],
    ['WATER', '150.00', '2.50'],
    ['MOBILE_TOP_UP', '50.00', '1.00'],
    ['MOBILE_TOP_UP', '67.00', '1.01'],
    ['INTERNET', '200.00', '2.00'],
    ['INTERNET', '200.01', '4.00'],
  ])('the default %s rule charges %s a fee of %s', (type, amount, fee) => {
    const rule = toFeeRule(row(DEFAULT_FEE_RULES[type]));

    expect(rule).toEqual(DEFAULT_FEE_RULES[type]);
    expect(createFeeStrategy(rule).calculateFee(new Decimal(amount))).toEqual(
      new Decimal(fee),
    );
  });
});
