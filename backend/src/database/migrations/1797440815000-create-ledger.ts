import { MigrationInterface, QueryRunner } from 'typeorm';

// Runs after payments and before commissions, which references ledger_entries.
// Requires audit_records.
export class CreateLedger1797440815000 implements MigrationInterface {
  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE top_ups (
        top_up_id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        wallet_id uuid NOT NULL REFERENCES wallets (wallet_id),
        cash_agent_id uuid REFERENCES accounts (account_id),
        amount numeric(19,2) NOT NULL CHECK (amount > 0 AND amount < 'NaN'),
        method text NOT NULL,
        created_at timestamptz NOT NULL DEFAULT now(),
        CONSTRAINT ck_top_ups_agent CHECK (
          (method = 'SIMULATED_CARD' AND cash_agent_id IS NULL)
          OR (method = 'AGENT_CASH' AND cash_agent_id IS NOT NULL))
      )`);
    await queryRunner.query(`
      CREATE TABLE fund_holds (
        hold_id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        payment_id uuid NOT NULL UNIQUE,
        wallet_id uuid NOT NULL,
        amount numeric(19,2) NOT NULL CHECK (amount > 0 AND amount < 'NaN'),
        status text NOT NULL CHECK (status IN ('ACTIVE', 'CAPTURED', 'RELEASED')),
        created_at timestamptz NOT NULL DEFAULT now(),
        resolved_at timestamptz,
        UNIQUE (hold_id, payment_id, wallet_id),
        FOREIGN KEY (payment_id, wallet_id)
          REFERENCES payments (payment_id, funding_wallet_id),
        CHECK ((status = 'ACTIVE') = (resolved_at IS NULL))
      )`);
    await queryRunner.query(`
      CREATE TABLE ledger_entries (
        entry_id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        wallet_id uuid NOT NULL REFERENCES wallets (wallet_id),
        payment_id uuid REFERENCES payments (payment_id),
        hold_id uuid,
        top_up_id uuid UNIQUE REFERENCES top_ups (top_up_id),
        audit_id uuid NOT NULL UNIQUE REFERENCES audit_records (audit_id),
        entry_type text NOT NULL,
        available_delta numeric(19,2) NOT NULL,
        held_delta numeric(19,2) NOT NULL,
        reason text NOT NULL,
        created_at timestamptz NOT NULL DEFAULT now(),
        FOREIGN KEY (hold_id, payment_id, wallet_id)
          REFERENCES fund_holds (hold_id, payment_id, wallet_id),
        CONSTRAINT ck_ledger_entries_finite
          CHECK (available_delta < 'NaN' AND held_delta < 'NaN'),
        CONSTRAINT ck_ledger_entries_shape CHECK (CASE entry_type
          WHEN 'TOP_UP' THEN available_delta > 0 AND held_delta = 0
            AND top_up_id IS NOT NULL AND num_nonnulls(payment_id, hold_id) = 0
          WHEN 'COMMISSION' THEN available_delta > 0 AND held_delta = 0
            AND payment_id IS NOT NULL AND num_nonnulls(top_up_id, hold_id) = 0
          WHEN 'HOLD' THEN available_delta < 0 AND held_delta = -available_delta
            AND num_nonnulls(payment_id, hold_id) = 2 AND top_up_id IS NULL
          WHEN 'CAPTURE' THEN available_delta = 0 AND held_delta < 0
            AND num_nonnulls(payment_id, hold_id) = 2 AND top_up_id IS NULL
          WHEN 'RELEASE' THEN available_delta > 0 AND held_delta = -available_delta
            AND num_nonnulls(payment_id, hold_id) = 2 AND top_up_id IS NULL
          ELSE false END)
      )`);
    // One hold, one capture or release, and one commission per payment.
    await queryRunner.query(`
      CREATE INDEX ix_ledger_entries_wallet ON ledger_entries (wallet_id);
      CREATE UNIQUE INDEX uq_ledger_entries_hold
        ON ledger_entries (hold_id) WHERE entry_type = 'HOLD';
      CREATE UNIQUE INDEX uq_ledger_entries_resolution
        ON ledger_entries (hold_id) WHERE entry_type IN ('CAPTURE', 'RELEASE');
      CREATE UNIQUE INDEX uq_ledger_entries_commission
        ON ledger_entries (payment_id) WHERE entry_type = 'COMMISSION'`);
  }

  // Deletes the whole ledger. Only for a disposable database.
  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP TABLE ledger_entries`);
    await queryRunner.query(`DROP TABLE fund_holds`);
    await queryRunner.query(`DROP TABLE top_ups`);
  }
}
