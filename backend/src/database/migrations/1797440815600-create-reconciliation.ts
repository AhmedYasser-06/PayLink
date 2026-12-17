import { MigrationInterface, QueryRunner } from 'typeorm';

// Runs after the payments migration.
export class CreateReconciliation1797440815600 implements MigrationInterface {
  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE settlement_files (
        settlement_id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        biller_id uuid NOT NULL REFERENCES billers (biller_id),
        file_name text NOT NULL,
        business_date date NOT NULL,
        content_hash text NOT NULL,
        received_at timestamptz NOT NULL DEFAULT now(),
        UNIQUE (biller_id, business_date, content_hash)
      )`);
    await queryRunner.query(`
      CREATE TABLE settlement_entries (
        entry_id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        settlement_id uuid NOT NULL REFERENCES settlement_files,
        line_no integer NOT NULL CHECK (line_no > 0),
        payment_reference text NOT NULL,
        biller_reference text,
        amount numeric(19,2) NOT NULL CHECK (amount > 0),
        UNIQUE (settlement_id, line_no)
      )`);
    await queryRunner.query(`
      CREATE TABLE reconciliation_reports (
        report_id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        settlement_id uuid NOT NULL UNIQUE REFERENCES settlement_files,
        generated_at timestamptz NOT NULL DEFAULT now()
      )`);
    await queryRunner.query(`
      CREATE TABLE reconciliation_differences (
        difference_id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        report_id uuid NOT NULL REFERENCES reconciliation_reports,
        payment_id uuid REFERENCES payments (payment_id),
        payment_reference text NOT NULL,
        description text NOT NULL,
        resolution text CHECK (resolution IN ('CONFIRMED', 'REFUSED')),
        resolved_at timestamptz,
        detected_at timestamptz NOT NULL DEFAULT now()
      )`);
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP TABLE reconciliation_differences`);
    await queryRunner.query(`DROP TABLE reconciliation_reports`);
    await queryRunner.query(`DROP TABLE settlement_entries`);
    await queryRunner.query(`DROP TABLE settlement_files`);
  }
}
