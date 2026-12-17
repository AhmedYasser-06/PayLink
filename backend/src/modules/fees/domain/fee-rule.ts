import { Decimal } from 'decimal.js';

export type ServiceType =
  | 'ELECTRICITY'
  | 'WATER'
  | 'MOBILE_TOP_UP'
  | 'INTERNET';

// Same fields as the fee_rules table in docs/design/erd.puml.
export type FeeRule =
  | { ruleType: 'FIXED'; fixedAmount: Decimal }
  | { ruleType: 'PERCENTAGE'; percentageRate: Decimal; minimumFee: Decimal }
  | {
      ruleType: 'TIERED';
      tierThreshold: Decimal;
      lowerTierFee: Decimal;
      upperTierFee: Decimal;
    };

export type FeeRules = Record<ServiceType, FeeRule>;
