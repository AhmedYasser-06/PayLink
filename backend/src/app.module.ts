import { Module } from '@nestjs/common';
import { AuditModule } from './audit/audit.module';
import { EventsModule } from './events/events.module';
import { HealthController } from './health.controller';
import { NotificationsModule } from './notifications/notifications.module';
import { SettingsModule } from './settings/settings.module';

@Module({
  imports: [EventsModule, NotificationsModule, AuditModule, SettingsModule],
  controllers: [HealthController],
})
export class AppModule {}
