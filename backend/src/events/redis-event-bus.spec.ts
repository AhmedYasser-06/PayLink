import { DomainEvent } from './domain-events';
import { RedisEventBus } from './redis-event-bus';

// Runs only when a real Redis is available: REDIS_URL=redis://localhost:6379 npm test
const describeRedis = process.env.REDIS_URL ? describe : describe.skip;

describeRedis('RedisEventBus (real Redis)', () => {
  const url = process.env.REDIS_URL as string;
  const event: DomainEvent = {
    type: 'payment.completed',
    paymentId: 'p-1',
    customerId: 'c-1',
    billerName: 'ElectroCo',
    amount: '350.00',
    fee: '2.50',
    total: '352.50',
    occurredAt: '2026-12-17T10:00:00Z',
  };

  it('delivers an event published by one bus to a subscriber on another bus', async () => {
    const publisher = new RedisEventBus(url);
    const subscriber = new RedisEventBus(url);
    const received = new Promise<DomainEvent>((resolve) => subscriber.subscribe('payment.completed', resolve));
    await new Promise((r) => setTimeout(r, 300)); // pub/sub drops events sent before the SUBSCRIBE lands

    await publisher.publish(event);

    await expect(received).resolves.toEqual(event);
    await Promise.all([publisher.onModuleDestroy(), subscriber.onModuleDestroy()]);
  });
});
