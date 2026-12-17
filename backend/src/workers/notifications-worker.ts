import { Module } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { AuditModule } from '../audit/audit.module';
import { EventsModule } from '../events/events.module';
import { NotificationsModule } from '../notifications/notifications.module';
import { SettingsModule } from '../settings/settings.module';

@Module({ imports: [EventsModule, AuditModule, SettingsModule, NotificationsModule] })
class NotificationsWorkerModule {}

// Separate process: NotificationService subscribes to payment events through Redis, so SMS retries
// never run inside the API process that completed the payment.
async function bootstrap() {
  if (!process.env.REDIS_URL) {
    throw new Error('REDIS_URL is required for the notifications worker');
  }
  const app = await NestFactory.createApplicationContext(NotificationsWorkerModule);
  app.enableShutdownHooks();
}
void bootstrap();
