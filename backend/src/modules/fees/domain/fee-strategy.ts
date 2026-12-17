import { Decimal } from 'decimal.js';
import { FeeRule } from './fee-rule';

export interface FeeStrategy {
  calculateFee(amount: Decimal): Decimal;
}

export class FixedFeeStrategy implements FeeStrategy {
  constructor(private readonly fixedAmount: Decimal) {}

  calculateFee(): Decimal {
    return this.fixedAmount;
  }
}

export class PercentageFeeStrategy implements FeeStrategy {
  constructor(
    private readonly percentageRate: Decimal,
    private readonly minimumFee: Decimal,
  ) {}

  calculateFee(amount: Decimal): Decimal {
    const percentageFee = amount
      .times(this.percentageRate)
      .toDecimalPlaces(2, Decimal.ROUND_HALF_UP);
    return Decimal.max(percentageFee, this.minimumFee);
  }
}

export class TieredFeeStrategy implements FeeStrategy {
  constructor(
    private readonly tierThreshold: Decimal,
    private readonly lowerTierFee: Decimal,
    private readonly upperTierFee: Decimal,
  ) {}

  calculateFee(amount: Decimal): Decimal {
    return amount.lte(this.tierThreshold)
      ? this.lowerTierFee
      : this.upperTierFee;
  }
}

export function createFeeStrategy(rule: FeeRule): FeeStrategy {
  switch (rule.ruleType) {
    case 'FIXED':
      return new FixedFeeStrategy(rule.fixedAmount);
    case 'PERCENTAGE':
      return new PercentageFeeStrategy(rule.percentageRate, rule.minimumFee);
    case 'TIERED':
      return new TieredFeeStrategy(
        rule.tierThreshold,
        rule.lowerTierFee,
        rule.upperTierFee,
      );
  }
}
