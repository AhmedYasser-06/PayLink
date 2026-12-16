import { Decimal } from 'decimal.js';
import {
  createFeeStrategy,
  FixedFeeStrategy,
  PercentageFeeStrategy,
  TieredFeeStrategy,
} from './fee-strategy';

describe('createFeeStrategy', () => {
  it('selects the strategy that matches the rule type', () => {
    const one = new Decimal(1);

    expect(
      createFeeStrategy({ ruleType: 'FIXED', fixedAmount: one }),
    ).toBeInstanceOf(FixedFeeStrategy);
    expect(
      createFeeStrategy({
        ruleType: 'PERCENTAGE',
        percentageRate: one,
        minimumFee: one,
      }),
    ).toBeInstanceOf(PercentageFeeStrategy);
    expect(
      createFeeStrategy({
        ruleType: 'TIERED',
        tierThreshold: one,
        lowerTierFee: one,
        upperTierFee: one,
      }),
    ).toBeInstanceOf(TieredFeeStrategy);
  });
});
