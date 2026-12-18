import { BadRequestException } from '@nestjs/common';
import { DomainEvent, InProcessEventBus } from '../events/domain-events';
import { NotificationChannel } from './notification-channels';
import { NotificationService } from './notification.service';
import { NotificationsController } from './notifications.controller';

class FakeChannel implements NotificationChannel {
  readonly sent: string[] = [];

  send(_recipientId: string, body: string): Promise<void> {
    this.sent.push(body);
    return Promise.resolve();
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

const failed: DomainEvent = {
  type: 'payment.failed',
  paymentId: 'pay-2',
  customerId: 'acc-1',
  billerName: 'Giza Water',
  total: '102.50',
  reason: 'biller rejected the bill reference',
  occurredAt: '2026-12-17T10:05:00.000Z',
};

function setup() {
  const bus = new InProcessEventBus();
  const sms = new FakeChannel();
  const email = new FakeChannel();
  const push = new FakeChannel();
  const service = new NotificationService(bus, { sms, email, push });
  service.onModuleInit();
  return { bus, sms, email, push, service };
}

describe('NotificationService', () => {
  it('sends SMS, email and push from the completed template when a payment completes', async () => {
    const { bus, sms, email, push, service } = setup();

    await bus.publish(completed);

    const body =
      'PayLink: your payment pay-1 to Cairo Electricity is complete. ' +
      'Amount 350.00 EGP + fee 2.50 EGP = 352.50 EGP.';
    expect(sms.sent).toEqual([body]);
    expect(email.sent).toEqual([body]);
    expect(push.sent).toEqual([body]);
    expect(service.listFor('acc-1').map((n) => [n.channel, n.template, n.status, n.attempts])).toEqual([
      ['sms', 'payment.completed', 'sent', 1],
      ['email', 'payment.completed', 'sent', 1],
      ['push', 'payment.completed', 'sent', 1],
    ]);
  });

  it('states the clear failure reason in the SMS when a payment fails', async () => {
    const { bus, sms, push } = setup();

    await bus.publish(failed);

    expect(sms.sent[0]).toContain('Reason: biller rejected the bill reference.');
    expect(push.sent).toEqual(sms.sent);
  });

  it('tells the customer that a payment without an answer is still being processed', async () => {
    const { bus, sms, push } = setup();

    await bus.publish({
      type: 'payment.processing',
      paymentId: 'pay-3',
      customerId: 'acc-1',
      billerName: 'ElectroCo',
      total: '352.50',
      occurredAt: '2026-12-17T10:00:00.000Z',
    });

    expect(sms.sent[0]).toContain('is still being processed');
    expect(push.sent).toEqual(sms.sent);
  });

  it('lists only the notifications of the requested recipient', async () => {
    const { bus, service } = setup();

    await bus.publish(completed);

    expect(service.listFor('acc-2')).toEqual([]);
  });
});

describe('NotificationsController', () => {
  it('rejects a request without recipientId', () => {
    const { service } = setup();
    expect(() => new NotificationsController(service).list(undefined)).toThrow(BadRequestException);
  });

  it('returns the recipient notifications', async () => {
    const { bus, service } = setup();
    await bus.publish(failed);

    const list = new NotificationsController(service).list('acc-1');

    expect(list).toHaveLength(3);
    expect(list[0]).toMatchObject({ id: 'ntf-1', channel: 'sms', recipientId: 'acc-1', status: 'sent' });
  });
});
