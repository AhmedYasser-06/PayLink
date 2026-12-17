# Observer pattern: payment outcomes and notifications

Owner: Person 4. Code: `backend/src/events/`, `backend/src/notifications/`, `backend/src/workers/`.

## Problem

US-22 needs an SMS and a push message (and an email) when a payment completes or fails, and the failure message must say why. US-23 says a failed SMS or email is retried 3 times and then marked undelivered, and hard case #5 says the payment must still complete when the SMS provider is down.

If the payment code calls the SMS provider itself, payments depend on notifications: an SMS outage or a slow retry loop becomes a payment failure or a slow payment. Every new channel or template also means editing the payment service. Phase 2 also requires Notifications and Reconciliation to move behind a message broker, which a direct call makes hard.

## Code before (direct call)

```ts
// payments.service.ts: payment completion calls the providers directly
async completePayment(payment: Payment): Promise<void> {
  this.ledger.recordLedgerEntry({ walletId: payment.walletId, type: 'capture', amount: payment.total });
  payment.status = 'completed';

  // Notification code inside the money path
  const body = `Your payment ${payment.id} to ${payment.billerName} is complete.`;
  await this.smsProvider.send(payment.customerPhone, body); // throws if the provider is down
  await this.pushProvider.send(payment.customerId, body);
}
```

When `smsProvider.send` throws, `completePayment` rejects after the money was captured. The caller sees an error for a payment that actually completed, and the push message is never sent.

## The AI refactoring prompt

The prompt was written by the team's workflow script for Claude Code (Claude Opus 5.5). In short, it said: implement the shared `DomainEvent` contract with an `InProcessEventBus` and a `RedisEventBus` chosen by `REDIS_URL`; build a `NotificationsModule` with simulated SMS, email and push senders behind a `NotificationChannel { send(recipientId, body) }` interface; add templates for `payment.completed` and `payment.failed` (the failure SMS must state the reason); add a `NotificationService` that subscribes to those events (Observer); retry a failed send 3 times (count injectable) and then mark it `undelivered`; never let a delivery failure reach the publisher; expose `GET /notifications?recipientId=`; commit the retry work test-first (failing spec, then fix, then refactor); and move notifications and reconciliation into separate worker processes behind Redis in docker compose.

## Critique of the AI answer

What was wrong, unnecessary or risky in the AI-generated approach, and what we did about it. Items 2 and 3 were found while reviewing the design, before they were committed.

1. **Retries block the publisher (fixed for the deployed stack).** `InProcessEventBus.publish()` awaits every handler, so with the default policy (3 retries, 500 ms apart) a payment that publishes `payment.completed` while SMS is down waits about 1.5 s before `publish()` resolves. Error isolation was right (the payment never fails), but the delay still lands on the payment request. We fixed it with the architecture, not by adding more code to the bus: under docker compose the API publishes to Redis (`publish()` returns after `PUBLISH`), and the retries run in `notifications-worker`. The in-process bus keeps awaiting handlers because that makes tests deterministic. This trade-off is documented here and in ADR-002.
2. **Duplicate delivery with two subscribers (fixed).** With `REDIS_URL` set, both the API and the worker import `NotificationsModule`, so both would subscribe and every customer would get each SMS twice. We added `NOTIFICATIONS_SUBSCRIBE=false` on the API service so the worker is the only subscriber.
3. **Worker containers reported unhealthy (fixed).** The workers reuse the backend image, whose `HEALTHCHECK` polls HTTP `/health`. The workers have no HTTP server, so compose would mark them unhealthy. We turn off the healthcheck for those two services.
4. **Hand-rolled retry bookkeeping (refactored).** The first passing version tracked `maxAttempts` and wrapped `setTimeout` in a new `Promise`. The refactor commit loops on `attempts <= retries` and uses `node:timers/promises`. The behaviour is unchanged and the specs still pass.
5. **Not done, on purpose.** We did not add exponential backoff, a dead-letter queue, persistence, or a retry scheduler. The brief only asks for "3 retries then undelivered", and storage is in-memory like the rest of the Phase 2 domain code. Risky point: notifications live in the worker's memory, so under compose `GET /notifications` on the API returns only what the API process itself recorded (nothing, since it no longer subscribes). Persisting notifications in PostgreSQL removes this gap.

## Final code (excerpt)

```ts
// backend/src/notifications/notification.service.ts
onModuleInit(): void {
  if (process.env.NOTIFICATIONS_SUBSCRIBE === 'false') {
    return;
  }
  this.bus.subscribe('payment.completed', (e) =>
    this.notify(e.customerId, 'payment.completed', templates['payment.completed'](e)),
  );
  this.bus.subscribe('payment.failed', (e) =>
    this.notify(e.customerId, 'payment.failed', templates['payment.failed'](e)),
  );
}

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
}
```

The payment side only publishes and has no knowledge of notifications:

```ts
await this.bus.publish({ type: 'payment.completed', paymentId, customerId, billerName, amount, fee, total, occurredAt });
```

## Roles and folder mapping

| Observer role | PayLink class | File |
|---|---|---|
| Subject (event source) | `EventBus` (`InProcessEventBus`, `RedisEventBus`) | `backend/src/events/domain-events.ts`, `backend/src/events/redis-event-bus.ts` |
| Event | `DomainEvent` (`payment.completed`, `payment.failed`) | `backend/src/events/domain-events.ts` |
| Concrete observer | `NotificationService` | `backend/src/notifications/notification.service.ts` |
| Delivery strategy | `NotificationChannel`: `SmsSender`, `EmailSender`, `PushSender` | `backend/src/notifications/notification-channels.ts` |
| Templates | `templates` | `backend/src/notifications/notification-templates.ts` |
| Separate process | notifications worker, reconciliation worker | `backend/src/workers/` |

Tests: `backend/src/events/domain-events.spec.ts` (handler isolation), `backend/src/notifications/notification.service.spec.ts` (templates, channels, endpoint), `backend/src/notifications/notification-retry.spec.ts` (retry, undelivered, hard case #5).
