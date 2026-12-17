# ADR-002 — Module communication

> **Draft by Person 4 — to merge with Person 3's ADR-002.** This file only adds the section below. The overall decision on synchronous calls between modules stays with Person 3 (see `docs/architecture.md`, ADR-002 and Section 10).

## Notifications & Reconciliation via broker

**Status:** Draft (implemented on branch `p4/events-notifications`).

### Context

Payment completion must not depend on notification delivery (US-22, US-23, hard case #5: the payment still completes when the SMS provider is down). Reconciliation of daily settlement files (US-26) is batch work that must not run on the API's request path. The brief requires Notifications and Reconciliation to evolve to an event-driven style through a message broker that runs in docker compose. `docs/architecture.md` Section 10 proposed RabbitMQ for this.

### Options

| | A. In-process events only | B. Redis pub/sub (chosen) | C. RabbitMQ |
|---|---|---|---|
| How | `InProcessEventBus` inside the API process | API publishes to Redis channels `paylink.<event type>`; workers subscribe | Durable queues per consumer, acks, redelivery |
| Extra infrastructure | None | One `redis:7-alpine` container | One RabbitMQ container, plus exchange and queue setup |
| Code size | Smallest | Small: `RedisEventBus` is about 50 lines with `ioredis` | Larger: connection and channel handling, acks, queue declarations |
| Payment latency when SMS is down | Publisher waits for the retries (about 1.5 s with the default policy) | `publish()` returns after `PUBLISH`; retries run in the worker | Same as B |
| Delivery guarantee | Lost if the process crashes mid-handler | At most once: events are lost if no worker is subscribed (restart, crash) | At least once: the queue keeps messages until a consumer acks |
| Scaling | Scales only with the API | Each worker instance receives every message, so two notification workers send twice | Competing consumers share one queue |
| Satisfies "broker in compose" | No | Yes | Yes |

### Decision

Use **B, Redis pub/sub**, behind the same `EventBus` interface as option A:

- `EventsModule` provides `EVENT_BUS`. It uses `RedisEventBus` when `REDIS_URL` is set and `InProcessEventBus` otherwise, so unit tests and local `npm run start` need no broker.
- docker compose runs `redis`, `notifications-worker` (`dist/workers/notifications-worker.js`) and `reconciliation-worker` (`dist/workers/reconciliation-worker.js`). The API sets `NOTIFICATIONS_SUBSCRIBE=false`, so the worker is the only notification subscriber.
- Subscribers never let errors reach the publisher. A failing handler is logged and isolated.

We picked B over C because it meets the requirement with the least code and operational work for a 4-person student project, and Redis is a single container with a one-line healthcheck. Moving to C later means writing one new `EventBus` implementation. Publishers and subscribers do not change.

### Consequences and risks

- **Events can be lost** while a worker is down, because Redis pub/sub does not store messages. For notifications this means a customer may miss an SMS during a worker restart. The money is not affected. Upgrade path: a transactional outbox in PostgreSQL plus Redis Streams or RabbitMQ (option C), as `docs/architecture.md` Section 10 proposes.
- **Run one replica of each worker.** Pub/sub delivers every message to every subscriber, so scaling the notification worker would duplicate messages.
- **Notification records live in the worker's memory** while storage is in-memory, so `GET /notifications` on the API does not see what the worker sent under compose. Persisting notifications in the shared database removes this gap.
- **Without Redis**, in-process mode makes the publisher wait for notification retries (Observer critique in `docs/patterns/observer.md`). This is acceptable for tests and single-process development only.
- **Reconciliation hook:** `ReconciliationHandler` in `backend/src/workers/reconciliation-handler.ts` is a placeholder that logs and reports `differences: 0`. Person 2 replaces `LoggingReconciliationHandler` with the real comparison. The event wiring stays the same.
