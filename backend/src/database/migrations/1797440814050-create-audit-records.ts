import { MigrationInterface, QueryRunner } from 'typeorm';

// Runs after accounts and before payments and the ledger, which reference audit_records.
export class CreateAuditRecords1797440814050 implements MigrationInterface {
  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE audit_records (
        audit_id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        actor_account_id uuid REFERENCES accounts (account_id),
        actor_reference text NOT NULL,
        action text NOT NULL,
        target_type text NOT NULL,
        target_reference text NOT NULL,
        reason text NOT NULL,
        occurred_at timestamptz NOT NULL DEFAULT now()
      );
      CREATE INDEX audit_records_target ON audit_records (target_reference)`);
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP TABLE audit_records`);
  }
}
