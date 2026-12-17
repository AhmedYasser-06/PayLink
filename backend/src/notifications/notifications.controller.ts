import { BadRequestException, Controller, Get, Query } from '@nestjs/common';
import { Notification, NotificationService } from './notification.service';

@Controller('notifications')
export class NotificationsController {
  constructor(private readonly notifications: NotificationService) {}

  @Get()
  list(@Query('recipientId') recipientId?: string): Notification[] {
    if (!recipientId?.trim()) {
      throw new BadRequestException('recipientId query parameter is required');
    }
    return this.notifications.listFor(recipientId.trim());
  }
}
