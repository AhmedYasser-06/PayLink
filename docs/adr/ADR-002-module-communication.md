# ADR-002: Module Communication

| | |
|---|---|
| Status | Direct calls: used by Payments and Fees. Broker: built by Person 4 and accepted by Person 3. Payments does not publish events yet |
| Authors | Person 3 (direct calls), Person 4 (broker) |
| Updated | 2026-12-17 |

## Context

Some steps of a payment need an immediate answer and must be saved together, such as holding funds. Others, such as sending an SMS, must never delay or undo a payment (hard case 5). The assignment also requires Notifications and Reconciliation to become event-driven, with a broker that runs in Docker Compose.

## Options: how modules communicate

| Option | Advantages | Disadvantages |
|---|---|---|
| Direct calls only | Simplest, with an immediate result and a shared transaction. | A slow SMS provider would slow down payments. |
| Events for everything | Modules depend less on each other. | Holding and capturing money would no longer be one transaction. Errors are harder to follow. |
| **Direct calls for money, events for side effects (chosen)** | Money stays consistent, and side effects cannot block it. | Two ways of communicating to understand and test. |

## Options: how events are sent

| | In-process events | Redis pub/sub (chosen) | RabbitMQ |
|---|---|---|---|
| Extra infrastructure | None | One Redis container | One RabbitMQ container, with queue setup |
| Code | Smallest | Small, about 50 lines | Larger |
| When SMS is down | The publisher waits for the retries | The worker retries, and the publisher continues | Same as Redis |
| If a worker is down | The work is in the same process | **Events are lost** | Messages wait in the queue |
| Several copies of a worker | Not possible | Each copy gets every message, so customers get duplicates | Copies share the work |
| Broker in Compose | No | Yes | Yes |

## Decision

1. **Direct calls for anything that moves money.** Payments calls the other modules through interfaces and passes them its database transaction. Biller calls happen outside any transaction, because they can take 10 seconds.
2. **Redis pub/sub for Notifications and Reconciliation**, behind a shared `EventBus` interface. Each runs as its own worker in Docker Compose. Without `REDIS_URL`, the same interface uses in-process events, so tests need no broker.

The Phase 1 architecture proposed RabbitMQ. We chose Redis because it meets the requirement with less code and setup. Changing to RabbitMQ later needs a new `EventBus` implementation, while publishers and subscribers stay the same.

```mermaid
flowchart LR
    Core[PayLink application] -.->|payment.completed, payment.failed| RB[Redis]
    Core -.->|settlement.file.received| RB
    RB --> N[Notifications worker]
    RB --> R[Reconciliation worker]
    R -->|reconciliation.report.ready| RB
```

Dotted arrows are not connected yet.

## Consequences

- If a step inside the transaction fails, the whole payment step is undone. This works only if every module uses the transaction it receives. The wallet does. The current audit log does not (see [payments-integration.md](../payments-integration.md)).
- **A customer can miss a message** if the worker is down when the event is sent. The money is not affected. Status changes are saved in `payment_status_history`, so a later version could find and send missing events, for example with an outbox table.
- Only one copy of each worker may run.
- Only Payments changes a payment status. Reconciliation reports differences and never updates a payment itself.
- Payments and Fees depend on each other: Payments calls Fees, and Fees uses the payment status type. This would have to change before separating them.

## Current state

| Part | State |
|---|---|
| Payments calls Fees directly | Built and tested |
| Payments reads settings through an interface | Connected to Person 4's settings inside `PaymentsModule` |
| Payments calls the wallet interface | Connected to the database wallet inside the modules |
| Payments calls biller and audit interfaces | Built, but not connected to the real modules |
| Event bus, Redis and both workers | Built by Person 4, who tested an event through Redis to the notifications worker |
| Payments publishes events | Not built |
| Event for an `Unknown` payment | Missing. Hard case 2 requires telling the customer that the payment is being processed |
| Reconciliation comparison | Placeholder that always reports 0 differences, waiting for Person 2 |
| Saved notifications | In the worker's memory only, so `GET /notifications` on the application returns nothing in Compose |
