import { DataSourceOptions } from 'typeorm';
import { ACCOUNTS_WALLET_ENTITIES } from '../accounts-wallet/accounts-wallet.entities';
import { CommissionEntity } from '../modules/fees/infrastructure/commission.entity';
import { FeeIncomeEntity } from '../modules/fees/infrastructure/fee-income.entity';
import { FeeRuleEntity } from '../modules/fees/infrastructure/fee-rule.entity';
import { PromotionEntity } from '../modules/fees/infrastructure/promotion.entity';
import { PaymentStatusHistoryEntity } from '../modules/payments/infrastructure/payment-status-history.entity';
import { PaymentEntity } from '../modules/payments/infrastructure/payment.entity';

// One connection for the whole app; every migration in ./migrations runs on startup.
export function databaseOptions(url: string): DataSourceOptions {
  return {
    type: 'postgres',
    url,
    entities: [
      ...ACCOUNTS_WALLET_ENTITIES,
      PaymentEntity,
      PaymentStatusHistoryEntity,
      FeeRuleEntity,
      PromotionEntity,
      CommissionEntity,
      FeeIncomeEntity,
    ],
    migrations: [`${__dirname}/migrations/*{.js,.ts}`],
    migrationsRun: true,
  };
}
