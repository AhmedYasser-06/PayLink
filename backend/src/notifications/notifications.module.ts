import { Module } from '@nestjs/common';
import { EmailSender, NotificationChannels, PushSender, SmsSender } from './notification-channels';
import { SettingsService } from '../settings/settings.service';
import {
  DEFAULT_RETRY,
  NOTIFICATION_CHANNELS,
  NOTIFICATION_RETRY,
  NotificationService,
  RetryPolicy,
} from './notification.service';
import { NotificationsController } from './notifications.controller';

@Module({
  controllers: [NotificationsController],
  providers: [
    NotificationService,
    {
      provide: NOTIFICATION_CHANNELS,
      useFactory: (): NotificationChannels => ({
        sms: new SmsSender(),
        email: new EmailSender(),
        push: new PushSender(),
      }),
    },
    {
      provide: NOTIFICATION_RETRY,
      inject: [SettingsService],
      // Getter: an admin change to notificationMaxRetries (FR-24) applies to the next delivery, no redeploy.
      useFactory: (settings: SettingsService): RetryPolicy => ({
        get retries() {
          return settings.get('notificationMaxRetries');
        },
        delayMs: DEFAULT_RETRY.delayMs,
      }),
    },
  ],
})
export class NotificationsModule {}
