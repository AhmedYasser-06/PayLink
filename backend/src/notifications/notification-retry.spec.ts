import { DomainEvent, InProcessEventBus } from '../events/domain-events';
import { NotificationChannel } from './notification-channels';
import { NotificationService } from './notification.service';

// Fails the first `failures` sends, then succeeds. Infinity = provider is down.
class FlakyChannel implements NotificationChannel {
  calls = 0;

  constructor(private readonly failures: number) {}

  send(): Promise<void> {
    this.calls += 1;
    return this.calls <= this.failures
      ? Promise.reject(new Error('provider unavailable'))
      : Promise.resolve();
  }
}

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

function setup(sms: NotificationChannel, retry?: { retries: number }) {
  const bus = new InProcessEventBus();
  const service = new NotificationService(
    bus,
    { sms, email: new FlakyChannel(0), push: new FlakyChannel(0) },
    { retries: 3, delayMs: 0, ...retry },
  );
  service.onModuleInit();
  return { bus, service };
}

const smsOf = (service: NotificationService) =>
  service.listFor('acc-1').find((n) => n.channel === 'sms');

describe('Notification failure and retry', () => {
  it('retries a failed SMS and marks it sent once the provider recovers', async () => {
    const sms = new FlakyChannel(2);
    const { bus, service } = setup(sms);

    await bus.publish(completed);

    expect(sms.calls).toBe(3);
    expect(smsOf(service)).toMatchObject({ status: 'sent', attempts: 3 });
  });

  it('hard case #5: SMS provider down -> undelivered after 1 + 3 attempts, payment publish still resolves', async () => {
    const sms = new FlakyChannel(Infinity);
    const { bus, service } = setup(sms);

    await expect(bus.publish(completed)).resolves.toBeUndefined();

    expect(sms.calls).toBe(4);
    expect(smsOf(service)).toMatchObject({ status: 'undelivered', attempts: 4 });
    const push = service.listFor('acc-1').find((n) => n.channel === 'push');
    expect(push).toMatchObject({ status: 'sent', attempts: 1 });
  });

  it('uses the injected retry count', async () => {
    const sms = new FlakyChannel(Infinity);
    const { bus, service } = setup(sms, { retries: 1 });

    await bus.publish(completed);

    expect(smsOf(service)).toMatchObject({ status: 'undelivered', attempts: 2 });
  });
});
