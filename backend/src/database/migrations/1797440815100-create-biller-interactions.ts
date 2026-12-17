import { MigrationInterface, QueryRunner } from 'typeorm';

// Runs after the payments migration.
export class CreateBillerInteractions1797440815100 implements MigrationInterface {
  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE biller_interactions (
        interaction_id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        biller_id uuid NOT NULL REFERENCES billers (biller_id),
        payment_id uuid,
        interaction_type text NOT NULL
          CHECK (interaction_type IN ('SUBMISSION', 'STATUS_QUERY', 'CALLBACK')),
        outcome text NOT NULL
          CHECK (outcome IN ('ACCEPTED', 'CONFIRMED', 'REFUSED', 'NO_RESPONSE')),
        payment_reference text,
        biller_reference text,
        refusal_code text,
        refusal_reason text,
        is_duplicate boolean NOT NULL DEFAULT false,
        correlation_error text,
        retry_no integer,
        occurred_at timestamptz NOT NULL DEFAULT now(),
        FOREIGN KEY (payment_id, biller_id)
          REFERENCES payments (payment_id, biller_id),
        CHECK (outcome <> 'REFUSED' OR btrim(coalesce(refusal_reason, '')) <> ''),
        CHECK (CASE WHEN interaction_type = 'STATUS_QUERY'
          THEN payment_id IS NOT NULL AND retry_no IS NOT NULL AND retry_no BETWEEN 1 AND 3
          ELSE retry_no IS NULL END)
      )`);
    await queryRunner.query(`
      CREATE UNIQUE INDEX uq_biller_interactions_retry
        ON biller_interactions (payment_id, retry_no)
        WHERE interaction_type = 'STATUS_QUERY'`);
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP TABLE biller_interactions`);
  }
}
