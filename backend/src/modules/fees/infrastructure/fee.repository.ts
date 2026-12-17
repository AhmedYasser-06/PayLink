import { EntityManager } from 'typeorm';
import { FeeRule } from '../domain/fee-rule';
import { Promotion } from '../domain/promotion';
import { CommissionEntity } from './commission.entity';
import { FeeIncomeEntity } from './fee-income.entity';
import { FeeRuleEntity } from './fee-rule.entity';
import { PromotionEntity } from './promotion.entity';

// The fee_rules shape check guarantees the columns each rule type needs.
export function toFeeRule(row: FeeRuleEntity): FeeRule {
  switch (row.ruleType) {
    case 'FIXED':
      return { ruleType: 'FIXED', fixedAmount: row.fixedAmount! };
    case 'PERCENTAGE':
      return {
        ruleType: 'PERCENTAGE',
        percentageRate: row.percentageRate!,
        minimumFee: row.minimumFee!,
      };
    case 'TIERED':
      return {
        ruleType: 'TIERED',
        tierThreshold: row.tierThreshold!,
        lowerTierFee: row.lowerTierFee!,
        upperTierFee: row.upperTierFee!,
      };
  }
}

// Pass a transaction's EntityManager to take part in that transaction.
export class FeeRepository {
  constructor(private readonly manager: EntityManager) {}

  async findRule(serviceId: string): Promise<FeeRule | null> {
    const row = await this.manager.findOneBy(FeeRuleEntity, { serviceId });
    return row && toFeeRule(row);
  }

  findPromotions(billerId: string): Promise<Promotion[]> {
    return this.manager.findBy(PromotionEntity, { billerId });
  }

  async addCommission(commission: Omit<CommissionEntity, 'id'>): Promise<void> {
    await this.manager.insert(CommissionEntity, commission);
  }

  async addFeeIncome(income: Omit<FeeIncomeEntity, 'id'>): Promise<void> {
    await this.manager.insert(FeeIncomeEntity, income);
  }
}
