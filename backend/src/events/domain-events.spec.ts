import { DomainEvent, InProcessEventBus } from './domain-events';

const completed: DomainEvent = {
  type: 'payment.completed',
  paymentId: 'pay-1',
  customerId: 'acc-1',
  billerName: 'Cairo Electricity',
  amount: '350.00',
  fee: '2.50',
  total: '352.50',
  occurredAt: '2026-12-17T10:00:00.000Z',
};

describe('InProcessEventBus', () => {
  it('delivers an event only to handlers of its type', async () => {
    const bus = new InProcessEventBus();
    const completedSeen: string[] = [];
    const failedSeen: string[] = [];
    bus.subscribe('payment.completed', (e) => {
      completedSeen.push(e.paymentId);
    });
    bus.subscribe('payment.failed', (e) => {
      failedSeen.push(e.paymentId);
    });

    await bus.publish(completed);

    expect(completedSeen).toEqual(['pay-1']);
    expect(failedSeen).toEqual([]);
  });

  it('keeps calling other handlers and resolves for the publisher when a handler throws', async () => {
    const bus = new InProcessEventBus();
    const seen: string[] = [];
    bus.subscribe('payment.completed', () => {
      throw new Error('sync boom');
    });
    bus.subscribe('payment.completed', () => Promise.reject(new Error('async boom')));
    bus.subscribe('payment.completed', (e) => {
      seen.push(e.total);
    });

    await expect(bus.publish(completed)).resolves.toBeUndefined();
    expect(seen).toEqual(['352.50']);
  });

  it('resolves when nobody is subscribed', async () => {
    await expect(new InProcessEventBus().publish(completed)).resolves.toBeUndefined();
  });
});
