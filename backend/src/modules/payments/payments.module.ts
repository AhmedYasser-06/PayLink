import { DynamicModule, Module, ModuleMetadata } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { PaymentFollowUpService } from './application/payment-follow-up.service';
import { PaymentJobs } from './application/payment-jobs';
import {
  ACCOUNTS_WALLET,
  AccountsWalletPort,
  AUDIT,
  AuditPort,
  BILLER,
  BILLER_INTERACTIONS,
  BillerInteractionPort,
  BillerPort,
  SETTINGS,
  SettingsPort,
} from './application/payment-ports';
import { PaymentService } from './application/payment.service';
import { PaymentController } from './presentation/payment.controller';

// Not imported by AppModule yet: no module provides the ports, the database
// connection or the login guard.
@Module({})
export class PaymentsModule {
  // The imports must export every port token and the DataSource.
  static register(imports: ModuleMetadata['imports']): DynamicModule {
    return {
      module: PaymentsModule,
      imports,
      controllers: [PaymentController],
      providers: [
        {
          provide: PaymentService,
          inject: [DataSource, ACCOUNTS_WALLET, BILLER, AUDIT, SETTINGS],
          useFactory: (
            dataSource: DataSource,
            wallet: AccountsWalletPort,
            biller: BillerPort,
            audit: AuditPort,
            settings: SettingsPort,
          ) =>
            new PaymentService(
              dataSource.manager,
              wallet,
              biller,
              audit,
              settings,
            ),
        },
        {
          provide: PaymentFollowUpService,
          inject: [
            DataSource,
            PaymentService,
            BILLER,
            BILLER_INTERACTIONS,
            SETTINGS,
          ],
          useFactory: (
            dataSource: DataSource,
            payments: PaymentService,
            biller: BillerPort,
            interactions: BillerInteractionPort,
            settings: SettingsPort,
          ) =>
            new PaymentFollowUpService(
              dataSource.manager,
              payments,
              biller,
              interactions,
              settings,
            ),
        },
        PaymentJobs,
      ],
      // For the callback endpoint of Biller Integration.
      exports: [PaymentFollowUpService],
    };
  }
}
