import { Logger, OnModuleDestroy } from '@nestjs/common';
import { Redis } from 'ioredis';
import {
  DomainEvent,
  DomainEventHandler,
  DomainEventType,
  EventBus,
  InProcessEventBus,
} from './domain-events';

const CHANNEL_PREFIX = 'paylink.';

// Redis pub/sub is fire-and-forget: an event published while no subscriber is connected is lost.
export class RedisEventBus implements EventBus, OnModuleDestroy {
  private readonly logger = new Logger(RedisEventBus.name);
  private readonly pub: Redis;
  private readonly sub: Redis;
  // Messages received from Redis are dispatched locally, with the same handler isolation.
  private readonly local = new InProcessEventBus();

  constructor(url: string) {
    this.pub = new Redis(url);
    this.sub = new Redis(url);
    this.sub.on('message', (_channel: string, raw: string) => {
      let event: DomainEvent;
      try {
        event = JSON.parse(raw) as DomainEvent;
      } catch {
        this.logger.error(`Dropped malformed event: ${raw}`);
        return;
      }
      void this.local.publish(event);
    });
  }

  async publish(e: DomainEvent): Promise<void> {
    await this.pub.publish(CHANNEL_PREFIX + e.type, JSON.stringify(e));
  }

  subscribe<T extends DomainEventType>(type: T, handler: DomainEventHandler<T>): void {
    this.local.subscribe(type, handler);
    this.sub.subscribe(CHANNEL_PREFIX + type).catch((err: unknown) => {
      this.logger.error(`Redis subscribe to ${type} failed: ${String(err)}`);
    });
  }

  async onModuleDestroy(): Promise<void> {
    await Promise.all([this.pub.quit(), this.sub.quit()]);
  }
}
