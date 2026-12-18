import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import { AccountsWalletModule } from './accounts-wallet/accounts-wallet.module';
import { adminAudit, AuditRecordsController, AuditRecordsModule } from './audit/audit-records';
import { AuditModule } from './audit/audit.module';
import { databaseOptions } from './database/database.options';
import { EVENT_BUS, EventBus } from './events/domain-events';
import { EventsModule } from './events/events.module';
import { PaymentOutcomePublisher } from './events/payment-outcome-events';
import { HealthController } from './health.controller';
import {
  BillerAdminModule,
  BillerApiModule,
  BillerIntegrationModule,
} from './modules/billers/billers.module';
import { PaymentsModule } from './modules/payments/payments.module';
import { ReconciliationModule } from './modules/reconciliation/reconciliation.module';
import { NotificationsModule } from './notifications/notifications.module';
import { SettingsModule } from './settings/settings.module';

if (!process.env.DATABASE_URL) {
  throw new Error('DATABASE_URL is required');
}
// TypeOrmModule makes the DataSource global, so the modules below only import their ports.
const database = TypeOrmModule.forRoot(databaseOptions(process.env.DATABASE_URL));
const accounts = AccountsWalletModule.register([AuditRecordsModule]);
const billers = BillerIntegrationModule.register([]);
const payments = PaymentsModule.register([AuditRecordsModule, accounts, billers]);

@Module({
  imports: [
    database,
    EventsModule,
    NotificationsModule,
    AuditModule,
    SettingsModule,
    AuditRecordsModule,
    accounts,
    payments,
    BillerApiModule.register([accounts, payments]),
    BillerAdminModule.register([accounts], adminAudit),
    ReconciliationModule.register([accounts, payments]),
  ],
  controllers: [HealthController, AuditRecordsController],
  providers: [
    {
      provide: PaymentOutcomePublisher,
      inject: [DataSource, EVENT_BUS],
      useFactory: (dataSource: DataSource, bus: EventBus) => {
        const publisher = new PaymentOutcomePublisher(dataSource, bus);
        dataSource.subscribers.push(publisher);
        return publisher;
      },
    },
  ],
})
export class AppModule {}
