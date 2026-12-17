import { DataSource, QueryRunner } from 'typeorm';
import { CommissionEntity } from '../modules/fees/infrastructure/commission.entity';
import { FeeIncomeEntity } from '../modules/fees/infrastructure/fee-income.entity';
import { FeeRuleEntity } from '../modules/fees/infrastructure/fee-rule.entity';
import { PromotionEntity } from '../modules/fees/infrastructure/promotion.entity';
import { PaymentStatusHistoryEntity } from '../modules/payments/infrastructure/payment-status-history.entity';
import { PaymentEntity } from '../modules/payments/infrastructure/payment.entity';
import { ACCOUNTS_WALLET_ENTITIES } from '../accounts-wallet/accounts-wallet.entities';
import { CreateAccountsAndWallets1797440814000 } from './migrations/1797440814000-create-accounts-and-wallets';
import { CreateLedger1797440815000 } from './migrations/1797440815000-create-ledger';
import { CreatePaymentsAndFees1797440814588 } from './migrations/1797440814588-create-payments-and-fees';
import { CreateCommissions1797440815588 } from './migrations/1797440815588-create-commissions';

const migrations = [
  new CreateAccountsAndWallets1797440814000(),
  new CreatePaymentsAndFees1797440814588(),
  new CreateLedger1797440815000(),
  new CreateCommissions1797440815588(),
];

// Reads the SQL text only. It does not prove that PostgreSQL accepts it.
describe('entities and migrations', () => {
  it('define the same columns, types and nullability', async () => {
    const sql: string[] = [];
    const recorder = {
      query: (text: string) => Promise.resolve(void sql.push(text)),
    } as unknown as QueryRunner;
    for (const migration of migrations) {
      await migration.up(recorder);
    }
    const inMigrations = sql
      .join(';\n')
      .split('CREATE TABLE ')
      .slice(1)
      .flatMap((table) => {
        const name = table.split(' ')[0];
        return [
          ...table.matchAll(
            /^ {8}(\w+) (uuid|text|boolean|jsonb|integer|timestamptz|numeric\(\d+,\d+\))( PRIMARY KEY| NOT NULL)?/gm,
          ),
        ].map(
          ([, column, type, required]) =>
            `${name}.${column} ${type}${required ? '' : ' null'}`,
        );
      });

    const dataSource = new DataSource({
      type: 'postgres',
      entities: [
        PaymentEntity,
        PaymentStatusHistoryEntity,
        FeeRuleEntity,
        PromotionEntity,
        CommissionEntity,
        FeeIncomeEntity,
        ...ACCOUNTS_WALLET_ENTITIES,
      ],
    });
    await (dataSource as any).buildMetadatas(); // no connection is opened
    const inEntities = dataSource.entityMetadatas.flatMap((entity) =>
      entity.columns.map((c) => {
        const size = c.type === 'numeric' ? `(${c.precision},${c.scale})` : '';
        return `${entity.tableName}.${c.databaseName} ${String(c.type)}${size}${c.isNullable ? ' null' : ''}`;
      }),
    );

    expect(inEntities).toHaveLength(95);
    expect(inMigrations.sort()).toEqual(inEntities.sort());
  });
});
