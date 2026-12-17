import { MigrationInterface, QueryRunner } from 'typeorm';

// Fees from section 2.6 of the brief. Needs the catalog and fee_rules tables.
export class SeedFeeRules1797440815200 implements MigrationInterface {
  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      INSERT INTO fee_rules (service_id, rule_type, fixed_amount) VALUES
        ('20000000-0000-4000-8000-000000000001', 'FIXED', 2.50),
        ('20000000-0000-4000-8000-000000000002', 'FIXED', 2.50);
      INSERT INTO fee_rules (service_id, rule_type, percentage_rate, minimum_fee)
        VALUES ('20000000-0000-4000-8000-000000000003', 'PERCENTAGE', 0.015, 1.00)`);
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      DELETE FROM fee_rules WHERE service_id IN (
        '20000000-0000-4000-8000-000000000001',
        '20000000-0000-4000-8000-000000000002',
        '20000000-0000-4000-8000-000000000003')`);
  }
}
