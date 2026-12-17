import { MigrationInterface, QueryRunner } from 'typeorm';

// Separate because it needs ledger_entries, which itself needs payments.
// Rename it to a later timestamp than the migration that creates ledger_entries.
export class CreateCommissions1797440815588 implements MigrationInterface {
  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE commissions (
        commission_id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        payment_id uuid NOT NULL UNIQUE REFERENCES payments (payment_id),
        agent_account_id uuid NOT NULL REFERENCES accounts (account_id),
        ledger_entry_id uuid NOT NULL UNIQUE
          REFERENCES ledger_entries (entry_id),
        rate numeric(9,6) NOT NULL CHECK (rate BETWEEN 0 AND 1),
        amount numeric(19,2) NOT NULL CHECK (amount > 0 AND amount < 'NaN'),
        credited_at timestamptz NOT NULL DEFAULT now()
      )`);
  }

  // Deletes all commission records. Only for a disposable database.
  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP TABLE commissions`);
  }
}
