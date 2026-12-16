import { MigrationInterface, QueryRunner } from 'typeorm';

// Requires accounts, wallets, billers, biller_services and audit_records.
// Every NUMERIC check with "< 'NaN'" refuses NaN, which sorts above all numbers.
export class CreatePaymentsAndFees1797440814588 implements MigrationInterface {
  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE payments (
        payment_id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        reference text NOT NULL UNIQUE CHECK (btrim(reference) <> ''),
        initiator_account_id uuid NOT NULL REFERENCES accounts (account_id),
        beneficiary_account_id uuid NOT NULL REFERENCES accounts (account_id),
        funding_wallet_id uuid NOT NULL,
        service_id uuid NOT NULL,
        biller_id uuid NOT NULL REFERENCES billers (biller_id),
        idempotency_key text NOT NULL CHECK (btrim(idempotency_key) <> ''),
        biller_reference text,
        bill_inputs jsonb NOT NULL CHECK (jsonb_typeof(bill_inputs) = 'object'),
        amount numeric(19,2) NOT NULL CHECK (amount > 0 AND amount < 'NaN'),
        service_fee numeric(19,2) NOT NULL
          CHECK (service_fee >= 0 AND service_fee < 'NaN'),
        total_amount numeric(19,2) NOT NULL
          GENERATED ALWAYS AS (amount + service_fee) STORED,
        commission_rate numeric(9,6) NOT NULL
          CHECK (commission_rate BETWEEN 0 AND 1),
        status text NOT NULL CHECK (status IN (
          'Initiated', 'FundsHeld', 'Rejected', 'SentToBiller',
          'Completed', 'Failed', 'Unknown', 'Refunded')),
        failure_reason text,
        created_at timestamptz NOT NULL DEFAULT now(),
        updated_at timestamptz NOT NULL DEFAULT now(),
        sent_at timestamptz,
        accepted_at timestamptz,
        callback_deadline timestamptz,
        unknown_at timestamptz,
        CONSTRAINT uq_payments_initiator_idempotency_key
          UNIQUE (initiator_account_id, idempotency_key),
        -- Targets for composite foreign keys in other tables.
        UNIQUE (payment_id, funding_wallet_id),
        UNIQUE (payment_id, biller_id),
        UNIQUE (payment_id, beneficiary_account_id),
        CONSTRAINT fk_payments_wallet_owned_by_initiator
          FOREIGN KEY (funding_wallet_id, initiator_account_id)
          REFERENCES wallets (wallet_id, owner_account_id),
        CONSTRAINT fk_payments_service_of_biller
          FOREIGN KEY (service_id, biller_id)
          REFERENCES biller_services (service_id, biller_id),
        CONSTRAINT ck_payments_callback_deadline CHECK (
          (accepted_at IS NULL AND callback_deadline IS NULL)
          OR (accepted_at IS NOT NULL AND callback_deadline IS NOT NULL
              AND callback_deadline > accepted_at))
      )`);
    await queryRunner.query(`
      CREATE INDEX ix_payments_initiator_created
        ON payments (initiator_account_id, created_at);
      CREATE INDEX ix_payments_beneficiary_created
        ON payments (beneficiary_account_id, created_at);
      CREATE INDEX ix_payments_status_unknown_at
        ON payments (status, unknown_at);
      CREATE INDEX ix_payments_status_callback_deadline
        ON payments (status, callback_deadline)`);

    await queryRunner.query(`
      CREATE TABLE payment_status_history (
        history_id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        payment_id uuid NOT NULL REFERENCES payments (payment_id),
        transition_no integer NOT NULL,
        previous_status text,
        new_status text NOT NULL,
        changed_at timestamptz NOT NULL DEFAULT now(),
        reason text NOT NULL,
        UNIQUE (payment_id, transition_no),
        UNIQUE (history_id, payment_id),
        CONSTRAINT ck_payment_status_history_transition CHECK (
          (transition_no = 1 AND previous_status IS NULL
            AND new_status = 'Initiated')
          OR (transition_no > 1 AND previous_status IS NOT NULL
            AND (previous_status, new_status) IN (
              ('Initiated', 'FundsHeld'),
              ('Initiated', 'Rejected'),
              ('FundsHeld', 'SentToBiller'),
              ('SentToBiller', 'Completed'),
              ('SentToBiller', 'Failed'),
              ('SentToBiller', 'Unknown'),
              ('Unknown', 'Completed'),
              ('Unknown', 'Failed'),
              ('Failed', 'Refunded'))))
      )`);

    await queryRunner.query(`
      CREATE TABLE fee_rules (
        rule_id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        service_id uuid NOT NULL UNIQUE REFERENCES biller_services (service_id),
        rule_type text NOT NULL,
        fixed_amount numeric(19,2)
          CHECK (fixed_amount >= 0 AND fixed_amount < 'NaN'),
        percentage_rate numeric(9,6) CHECK (percentage_rate BETWEEN 0 AND 1),
        minimum_fee numeric(19,2)
          CHECK (minimum_fee >= 0 AND minimum_fee < 'NaN'),
        tier_threshold numeric(19,2)
          CHECK (tier_threshold >= 0 AND tier_threshold < 'NaN'),
        lower_tier_fee numeric(19,2)
          CHECK (lower_tier_fee >= 0 AND lower_tier_fee < 'NaN'),
        upper_tier_fee numeric(19,2)
          CHECK (upper_tier_fee >= 0 AND upper_tier_fee < 'NaN'),
        CONSTRAINT ck_fee_rules_shape CHECK (CASE rule_type
          WHEN 'FIXED' THEN fixed_amount IS NOT NULL
            AND num_nonnulls(percentage_rate, minimum_fee, tier_threshold,
              lower_tier_fee, upper_tier_fee) = 0
          WHEN 'PERCENTAGE' THEN num_nonnulls(percentage_rate, minimum_fee) = 2
            AND num_nonnulls(fixed_amount, tier_threshold, lower_tier_fee,
              upper_tier_fee) = 0
          WHEN 'TIERED' THEN
            num_nonnulls(tier_threshold, lower_tier_fee, upper_tier_fee) = 3
            AND num_nonnulls(fixed_amount, percentage_rate, minimum_fee) = 0
          ELSE false END)
      )`);

    await queryRunner.query(`
      CREATE TABLE promotions (
        promotion_id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        biller_id uuid NOT NULL REFERENCES billers (biller_id),
        start_at timestamptz NOT NULL,
        end_at timestamptz NOT NULL,
        CHECK (end_at > start_at)
      )`);
    await queryRunner.query(
      `CREATE INDEX ix_promotions_biller ON promotions (biller_id)`,
    );

    await queryRunner.query(`
      CREATE TABLE fee_income (
        income_id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        payment_id uuid NOT NULL UNIQUE REFERENCES payments (payment_id),
        audit_id uuid NOT NULL UNIQUE REFERENCES audit_records (audit_id),
        amount numeric(19,2) NOT NULL CHECK (amount >= 0 AND amount < 'NaN'),
        recorded_at timestamptz NOT NULL DEFAULT now()
      )`);
  }

  // Deletes all payment and fee data. Only for a disposable database.
  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP TABLE fee_income`);
    await queryRunner.query(`DROP TABLE promotions`);
    await queryRunner.query(`DROP TABLE fee_rules`);
    await queryRunner.query(`DROP TABLE payment_status_history`);
    await queryRunner.query(`DROP TABLE payments`);
  }
}
