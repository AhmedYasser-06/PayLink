import { DynamicModule, Module, ModuleMetadata } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { queuePaymentOutcome } from '../../events/payment-outcome-events';
import { SettingsService } from '../../settings/settings.service';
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
import { PaymentSettings } from './infrastructure/payment-settings';
import { PaymentController } from './presentation/payment.controller';

// Not imported by AppModule yet: no module provides the other ports, the
// database connection or the login guard.
@Module({})
export class PaymentsModule {
  // The imports must export the DataSource and every port token except SETTINGS.
  // SettingsModule is global and provides SettingsService.
  static register(imports: ModuleMetadata['imports']): DynamicModule {
    return {
      module: PaymentsModule,
      imports,
      controllers: [PaymentController],
      providers: [
        {
          provide: SETTINGS,
          inject: [SettingsService],
          useFactory: (settings: SettingsService) =>
            new PaymentSettings(settings),
        },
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
              queuePaymentOutcome,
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
      // For Biller Integration and Reconciliation.
      exports: [PaymentFollowUpService, PaymentService],
    };
  }
}
