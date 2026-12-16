import { Column, Entity, PrimaryGeneratedColumn } from 'typeorm';

@Entity('promotions')
export class PromotionEntity {
  @PrimaryGeneratedColumn('uuid', { name: 'promotion_id' })
  id: string;

  @Column('uuid', { name: 'biller_id' })
  billerId: string;

  @Column('timestamptz', { name: 'start_at' })
  startAt: Date;

  // Inclusive.
  @Column('timestamptz', { name: 'end_at' })
  endAt: Date;
}
