import { Column, Entity, PrimaryGeneratedColumn } from 'typeorm';
import { PaymentStatus } from '../domain/payment-status';

@Entity('payment_status_history')
export class PaymentStatusHistoryEntity {
  @PrimaryGeneratedColumn('uuid', { name: 'history_id' })
  id: string;

  @Column('uuid', { name: 'payment_id' })
  paymentId: string;

  @Column('integer', { name: 'transition_no' })
  transitionNo: number;

  @Column('text', { name: 'previous_status', nullable: true })
  previousStatus: PaymentStatus | null;

  @Column('text', { name: 'new_status' })
  newStatus: PaymentStatus;

  @Column('timestamptz', { name: 'changed_at' })
  changedAt: Date;

  @Column('text')
  reason: string;
}
