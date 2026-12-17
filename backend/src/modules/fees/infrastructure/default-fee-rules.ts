import { Decimal } from 'decimal.js';
import { FeeRules } from '../domain/fee-rule';

// Seed values from the student brief, section 2.6. Each one becomes a fee_rules
// row once the Biller Catalog provides a service of that type.
export const DEFAULT_FEE_RULES: FeeRules = {
  ELECTRICITY: { ruleType: 'FIXED', fixedAmount: new Decimal('2.50') },
  WATER: { ruleType: 'FIXED', fixedAmount: new Decimal('2.50') },
  MOBILE_TOP_UP: {
    ruleType: 'PERCENTAGE',
    percentageRate: new Decimal('0.015'),
    minimumFee: new Decimal('1.00'),
  },
  INTERNET: {
    ruleType: 'TIERED',
    tierThreshold: new Decimal('200.00'),
    lowerTierFee: new Decimal('2.00'),
    upperTierFee: new Decimal('4.00'),
  },
};
