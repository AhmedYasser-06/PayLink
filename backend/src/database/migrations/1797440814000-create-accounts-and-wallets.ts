import { MigrationInterface, QueryRunner } from 'typeorm';

// Runs before the payments migration, which references accounts and wallets.
export class CreateAccountsAndWallets1797440814000 implements MigrationInterface {
  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE accounts (
        account_id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        account_type text NOT NULL
          CHECK (account_type IN ('CUSTOMER', 'AGENT', 'STAFF')),
        full_name text NOT NULL CHECK (btrim(full_name) <> ''),
        phone_number text NOT NULL CHECK (btrim(phone_number) <> ''),
        email text NOT NULL UNIQUE CHECK (email = lower(btrim(email))),
        passcode_hash text NOT NULL,
        verification_level text,
        staff_role text,
        is_blocked boolean NOT NULL DEFAULT false,
        blocked_until timestamptz,
        created_at timestamptz NOT NULL DEFAULT now(),
        CONSTRAINT ck_accounts_type CHECK (CASE account_type
          WHEN 'CUSTOMER' THEN verification_level IN ('BASIC', 'VERIFIED')
            AND verification_level IS NOT NULL AND staff_role IS NULL
          WHEN 'AGENT' THEN num_nonnulls(verification_level, staff_role) = 0
          ELSE staff_role IN ('ADMIN', 'SUPPORT')
            AND staff_role IS NOT NULL AND verification_level IS NULL END)
      )`);
    await queryRunner.query(`
      CREATE TABLE wallets (
        wallet_id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        owner_account_id uuid NOT NULL UNIQUE REFERENCES accounts (account_id),
        currency text NOT NULL DEFAULT 'EGP' CHECK (currency = 'EGP'),
        -- Target for the composite foreign key in payments.
        UNIQUE (wallet_id, owner_account_id)
      )`);
    await queryRunner.query(`
      CREATE TABLE sessions (
        token_hash text PRIMARY KEY,
        account_id uuid NOT NULL REFERENCES accounts (account_id),
        expires_at timestamptz NOT NULL
      )`);
  }

  // Deletes all accounts and wallets. Only for a disposable database.
  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP TABLE sessions`);
    await queryRunner.query(`DROP TABLE wallets`);
    await queryRunner.query(`DROP TABLE accounts`);
  }
}
