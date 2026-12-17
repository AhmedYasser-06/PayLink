import { Module } from '@nestjs/common';
import { EmailSender, NotificationChannels, PushSender, SmsSender } from './notification-channels';
import { NOTIFICATION_CHANNELS, NotificationService } from './notification.service';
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
  ],
})
export class NotificationsModule {}
