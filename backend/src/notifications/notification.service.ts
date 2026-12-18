import { setTimeout as sleep } from 'node:timers/promises';
import { Inject, Injectable, Logger, OnModuleInit, Optional } from '@nestjs/common';
import { EVENT_BUS, type EventBus } from '../events/domain-events';
import type { ChannelName, NotificationChannels } from './notification-channels';
import { TemplateName, templates } from './notification-templates';

export const NOTIFICATION_CHANNELS = 'NOTIFICATION_CHANNELS';
export const NOTIFICATION_RETRY = 'NOTIFICATION_RETRY';

export interface RetryPolicy {
  retries: number;
  delayMs: number;
}

// Brief: a failed SMS/email is retried 3 times, then marked undelivered.
export const DEFAULT_RETRY: RetryPolicy = { retries: 3, delayMs: 500 };

export interface Notification {
  id: string;
  channel: ChannelName;
  recipientId: string;
  template: TemplateName;
  body: string;
  status: 'pending' | 'sent' | 'undelivered';
  attempts: number;
}

const CHANNEL_NAMES: ChannelName[] = ['sms', 'email', 'push'];

// Observer: subscribes to payment outcomes; the payment code never knows notifications exist.
@Injectable()
export class NotificationService implements OnModuleInit {
  private readonly logger = new Logger(NotificationService.name);
  private readonly notifications = new Map<string, Notification>();
  private seq = 1;

  constructor(
    @Inject(EVENT_BUS) private readonly bus: EventBus,
    @Inject(NOTIFICATION_CHANNELS) private readonly channels: NotificationChannels,
    @Optional() @Inject(NOTIFICATION_RETRY) private readonly retry: RetryPolicy = DEFAULT_RETRY,
  ) {}

  onModuleInit(): void {
    // Under docker compose the notifications worker is the only subscriber, so the API sets this to false.
    if (process.env.NOTIFICATIONS_SUBSCRIBE === 'false') {
      return;
    }
    this.bus.subscribe('payment.completed', (e) =>
      this.notify(e.customerId, 'payment.completed', templates['payment.completed'](e)),
    );
    this.bus.subscribe('payment.failed', (e) =>
      this.notify(e.customerId, 'payment.failed', templates['payment.failed'](e)),
    );
    this.bus.subscribe('payment.processing', (e) =>
      this.notify(e.customerId, 'payment.processing', templates['payment.processing'](e)),
    );
  }

  listFor(recipientId: string): Notification[] {
    return [...this.notifications.values()]
      .filter((n) => n.recipientId === recipientId)
      .map((n) => ({ ...n }));
  }

  private async notify(recipientId: string, template: TemplateName, body: string): Promise<void> {
    await Promise.all(
      CHANNEL_NAMES.map((channel) => {
        const notification: Notification = {
          id: `ntf-${this.seq++}`,
          channel,
          recipientId,
          template,
          body,
          status: 'pending',
          attempts: 0,
        };
        this.notifications.set(notification.id, notification);
        return this.deliver(notification);
      }),
    );
  }

  // Never throws: a delivery failure must not reach the payment that published the event.
  private async deliver(n: Notification): Promise<void> {
    // 1 first attempt + `retries` retries, waiting delayMs before each retry.
    while (n.attempts <= this.retry.retries) {
      if (n.attempts > 0) {
        await sleep(this.retry.delayMs);
      }
      n.attempts += 1;
      try {
        await this.channels[n.channel].send(n.recipientId, n.body);
        n.status = 'sent';
        return;
      } catch (err) {
        this.logger.warn(`${n.channel} ${n.id} attempt ${n.attempts} failed: ${String(err)}`);
      }
    }
    n.status = 'undelivered';
    this.logger.warn(`${n.channel} ${n.id} undelivered after ${n.attempts} attempts`);
  }
}
