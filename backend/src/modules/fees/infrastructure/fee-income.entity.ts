import { Decimal } from 'decimal.js';
import { Column, Entity, PrimaryGeneratedColumn } from 'typeorm';
import { MONEY } from '../../../database/numeric-column';

@Entity('fee_income')
export class FeeIncomeEntity {
  @PrimaryGeneratedColumn('uuid', { name: 'income_id' })
  id: string;

  @Column('uuid', { name: 'payment_id' })
  paymentId: string;

  @Column('uuid', { name: 'audit_id' })
  auditId: string;

  // The gross service fee.
  @Column({ ...MONEY, name: 'amount' })
  amount: Decimal;

  @Column('timestamptz', { name: 'recorded_at' })
  recordedAt: Date;
}
