import { Decimal } from 'decimal.js';
import { Column, Entity, PrimaryGeneratedColumn } from 'typeorm';
import { MONEY, RATE } from '../../../database/numeric-column';
import type { FeeRule } from '../domain/fee-rule';

@Entity('fee_rules')
export class FeeRuleEntity {
  @PrimaryGeneratedColumn('uuid', { name: 'rule_id' })
  id: string;

  @Column('uuid', { name: 'service_id' })
  serviceId: string;

  @Column('text', { name: 'rule_type' })
  ruleType: FeeRule['ruleType'];

  @Column({ ...MONEY, name: 'fixed_amount', nullable: true })
  fixedAmount: Decimal | null;

  @Column({ ...RATE, name: 'percentage_rate', nullable: true })
  percentageRate: Decimal | null;

  @Column({ ...MONEY, name: 'minimum_fee', nullable: true })
  minimumFee: Decimal | null;

  @Column({ ...MONEY, name: 'tier_threshold', nullable: true })
  tierThreshold: Decimal | null;

  @Column({ ...MONEY, name: 'lower_tier_fee', nullable: true })
  lowerTierFee: Decimal | null;

  @Column({ ...MONEY, name: 'upper_tier_fee', nullable: true })
  upperTierFee: Decimal | null;
}
