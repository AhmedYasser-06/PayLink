import { NestFactory } from '@nestjs/core';
import { AuditModule } from '../audit/audit.module';
import { EventsModule } from '../events/events.module';
import { SettingsModule } from '../settings/settings.module';
import { SettingsService } from '../settings/settings.service';
import { NOTIFICATION_RETRY, RetryPolicy } from './notification.service';
import { NotificationsModule } from './notifications.module';

it('takes the retry count from settings and follows admin changes', async () => {
  delete process.env.REDIS_URL;
  const app = await NestFactory.createApplicationContext(
    { module: class {}, imports: [EventsModule, AuditModule, SettingsModule, NotificationsModule] },
    { logger: false },
  );
  const retry = app.get<RetryPolicy>(NOTIFICATION_RETRY);
  expect(retry.retries).toBe(3);
  app.get(SettingsService).set('notificationMaxRetries', 1, 'ops-1');
  expect(retry.retries).toBe(1);
  await app.close();
});
