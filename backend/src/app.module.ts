import { Module } from '@nestjs/common';
import { EventsModule } from './events/events.module';
import { NotificationsModule } from './notifications/notifications.module';
import { HealthController } from './health.controller';

@Module({
  imports: [EventsModule, NotificationsModule],
  controllers: [HealthController],
})
export class AppModule {}
