import { randomUUID } from 'node:crypto';
import { DataSource } from 'typeorm';
import { ACCOUNTS_WALLET_ENTITIES } from '../src/accounts-wallet/accounts-wallet.entities';
import { CreateAccountsAndWallets1797440814000 } from '../src/database/migrations/1797440814000-create-accounts-and-wallets';
import { CreateLedger1797440815000 } from '../src/database/migrations/1797440815000-create-ledger';
import { CreatePaymentsAndFees1797440814588 } from '../src/database/migrations/1797440814588-create-payments-and-fees';
import { CreateCommissions1797440815588 } from '../src/database/migrations/1797440815588-create-commissions';
import { CommissionEntity } from '../src/modules/fees/infrastructure/commission.entity';
import { FeeIncomeEntity } from '../src/modules/fees/infrastructure/fee-income.entity';
import { FeeRuleEntity } from '../src/modules/fees/infrastructure/fee-rule.entity';
import { PromotionEntity } from '../src/modules/fees/infrastructure/promotion.entity';
import { PaymentStatusHistoryEntity } from '../src/modules/payments/infrastructure/payment-status-history.entity';
import { PaymentEntity } from '../src/modules/payments/infrastructure/payment.entity';

// Creates a new schema in a disposable PostgreSQL database. The parent tables
// are minimal stand-ins for the ones the other modules own. With realAccounts,
// the accounts, wallet and ledger tables come from their migrations, empty.
export async function createTestDatabase(url: string, realAccounts = false) {
  const schema = `paylink_test_${randomUUID().replaceAll('-', '')}`;
  const ids = {
    account: randomUUID(),
    wallet: randomUUID(),
    otherAccount: randomUUID(),
    otherWallet: randomUUID(),
    biller: randomUUID(),
    service: randomUUID(),
    otherService: randomUUID(),
  };
  const connect = () =>
    new DataSource({
      type: 'postgres',
      url,
      schema,
      extra: { options: `-c search_path=${schema}` },
      entities: [
        PaymentEntity,
        PaymentStatusHistoryEntity,
        FeeRuleEntity,
        PromotionEntity,
        CommissionEntity,
        FeeIncomeEntity,
        ...ACCOUNTS_WALLET_ENTITIES,
      ],
    }).initialize();

  const dataSource = await connect();
  const runner = dataSource.createQueryRunner();
  await dataSource.query(`CREATE SCHEMA ${schema}`);
  if (realAccounts) {
    await new CreateAccountsAndWallets1797440814000().up(runner);
  } else {
    await dataSource.query(`
      CREATE TABLE accounts (account_id uuid PRIMARY KEY);
      CREATE TABLE wallets (
        wallet_id uuid PRIMARY KEY,
        owner_account_id uuid NOT NULL REFERENCES accounts,
        UNIQUE (wallet_id, owner_account_id));
      CREATE TABLE ledger_entries (entry_id uuid PRIMARY KEY);
      INSERT INTO accounts VALUES ('${ids.account}'), ('${ids.otherAccount}');
      INSERT INTO wallets VALUES
        ('${ids.wallet}', '${ids.account}'),
        ('${ids.otherWallet}', '${ids.otherAccount}')`);
  }
  await dataSource.query(`
    CREATE TABLE billers (biller_id uuid PRIMARY KEY);
    CREATE TABLE biller_services (
      service_id uuid PRIMARY KEY,
      biller_id uuid NOT NULL REFERENCES billers,
      UNIQUE (service_id, biller_id));
    CREATE TABLE audit_records (audit_id uuid PRIMARY KEY);
    INSERT INTO billers VALUES ('${ids.biller}');
    INSERT INTO biller_services VALUES
      ('${ids.service}', '${ids.biller}'),
      ('${ids.otherService}', '${ids.biller}')`);
  await new CreatePaymentsAndFees1797440814588().up(runner);
  if (realAccounts) {
    await new CreateLedger1797440815000().up(runner);
  }
  await new CreateCommissions1797440815588().up(runner);
  await runner.release();

  return {
    schema,
    ids,
    dataSource,
    connect,
    async drop() {
      await dataSource.query(`DROP SCHEMA ${schema} CASCADE`);
      await dataSource.destroy();
    },
  };
}
