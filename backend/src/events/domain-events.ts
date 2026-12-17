import { Logger } from '@nestjs/common';

// Money fields are exact decimal strings (e.g. "352.50"), never JS numbers.
export type DomainEvent =
  | {
      type: 'payment.completed';
      paymentId: string;
      customerId: string;
      billerName: string;
      amount: string;
      fee: string;
      total: string;
      occurredAt: string;
    }
  | {
      type: 'payment.failed';
      paymentId: string;
      customerId: string;
      billerName: string;
      total: string;
      reason: string;
      occurredAt: string;
    }
  | {
      type: 'payment.processing';
      paymentId: string;
      customerId: string;
      billerName: string;
      total: string;
      occurredAt: string;
    }
  | {
      type: 'settlement.file.received';
      billerId: string;
      fileName: string;
      rows: number;
      occurredAt: string;
    }
  | {
      type: 'reconciliation.report.ready';
      billerId: string;
      differences: number;
      occurredAt: string;
    };

export type DomainEventType = DomainEvent['type'];

export type DomainEventHandler<T extends DomainEventType> = (
  e: Extract<DomainEvent, { type: T }>,
) => Promise<void> | void;

export interface EventBus {
  publish(e: DomainEvent): Promise<void>;
  subscribe<T extends DomainEventType>(type: T, handler: DomainEventHandler<T>): void;
}

export const EVENT_BUS = 'EVENT_BUS';

export class InProcessEventBus implements EventBus {
  private readonly logger = new Logger(InProcessEventBus.name);
  private readonly handlers = new Map<DomainEventType, DomainEventHandler<any>[]>();

  subscribe<T extends DomainEventType>(type: T, handler: DomainEventHandler<T>): void {
    const list = this.handlers.get(type) ?? [];
    list.push(handler);
    this.handlers.set(type, list);
  }

  // A failing subscriber is logged and isolated: it never reaches the publisher or other subscribers.
  async publish(e: DomainEvent): Promise<void> {
    const list = this.handlers.get(e.type) ?? [];
    await Promise.all(
      list.map(async (handler) => {
        try {
          await handler(e);
        } catch (err) {
          this.logger.error(`Handler for ${e.type} failed: ${String(err)}`);
        }
      }),
    );
  }
}
