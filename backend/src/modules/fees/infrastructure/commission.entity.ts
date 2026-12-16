import { Decimal } from 'decimal.js';
import { Column, Entity, PrimaryGeneratedColumn } from 'typeorm';
import { MONEY, RATE } from '../../../database/numeric-column';

@Entity('commissions')
export class CommissionEntity {
  @PrimaryGeneratedColumn('uuid', { name: 'commission_id' })
  id: string;

  @Column('uuid', { name: 'payment_id' })
  paymentId: string;

  @Column('uuid', { name: 'agent_account_id' })
  agentAccountId: string;

  @Column('uuid', { name: 'ledger_entry_id' })
  ledgerEntryId: string;

  @Column({ ...RATE, name: 'rate' })
  rate: Decimal;

  @Column({ ...MONEY, name: 'amount' })
  amount: Decimal;

  @Column('timestamptz', { name: 'credited_at' })
  creditedAt: Date;
}
