import {
  DynamicModule,
  Inject,
  Module,
  ModuleMetadata,
  OnApplicationBootstrap,
} from '@nestjs/common';
import { DataSource } from 'typeorm';
import { ACCOUNTS_WALLET } from '../modules/payments/application/payment-ports';
import { SettingsService } from '../settings/settings.service';
import { ACCOUNTS_AUDIT, AccountsAuditPort } from './accounts-audit.port';
import { AccountsWalletAdapter } from './accounts-wallet.adapter';
import { AccountsController } from './accounts.controller';
import { AccountsService } from './accounts.service';
import { WalletService } from './wallet.service';

// Not imported by AppModule yet: nothing provides the database connection or an
// audit log that is saved in the database.
@Module({})
export class AccountsWalletModule implements OnApplicationBootstrap {
  constructor(
    @Inject(AccountsService) private readonly accounts: AccountsService,
  ) {}

  // The imports must export the DataSource and ACCOUNTS_AUDIT.
  static register(imports: ModuleMetadata['imports']): DynamicModule {
    return {
      module: AccountsWalletModule,
      imports,
      controllers: [AccountsController],
      providers: [
        {
          provide: AccountsService,
          inject: [DataSource, ACCOUNTS_AUDIT],
          useFactory: (dataSource: DataSource, audit: AccountsAuditPort) =>
            new AccountsService(dataSource.manager, audit),
        },
        {
          provide: WalletService,
          inject: [DataSource, ACCOUNTS_AUDIT],
          useFactory: (dataSource: DataSource, audit: AccountsAuditPort) =>
            new WalletService(dataSource.manager, audit),
        },
        {
          provide: ACCOUNTS_WALLET,
          inject: [AccountsService, WalletService, SettingsService],
          useFactory: (
            accounts: AccountsService,
            wallet: WalletService,
            settings: SettingsService,
          ) => new AccountsWalletAdapter(accounts, wallet, settings),
        },
      ],
      // AccountsService is what AuthGuard needs in other modules.
      exports: [AccountsService, ACCOUNTS_WALLET],
    };
  }

  async onApplicationBootstrap(): Promise<void> {
    const { ADMIN_EMAIL, ADMIN_PASSCODE, ADMIN_PHONE } = process.env;
    if (ADMIN_EMAIL && ADMIN_PASSCODE && ADMIN_PHONE) {
      await this.accounts.createFirstAdmin({
        fullName: 'First admin',
        phoneNumber: ADMIN_PHONE,
        email: ADMIN_EMAIL,
        passcode: ADMIN_PASSCODE,
      });
    }
  }
}
