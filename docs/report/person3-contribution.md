# Final Report: Person 3 Contribution

Payment Processing, Fees and Architecture, by Beshoy Robert. State of the code: 2026-12-17.

This text is for sections 2, 3, 4, 6 and 9 of the [report outline](../final-report-outline.md).

## Architecture overview (section 2)

PayLink is a layered modular monolith: one NestJS application with a PostgreSQL database, plus two workers that receive events through Redis.

| Decision | Reason | Details |
|---|---|---|
| Layered modular monolith | A payment changes several modules in one transaction | [ADR-001](../adr/ADR-001-architecture-style.md) |
| Direct calls for money, events for side effects | An SMS failure must never affect a payment | [ADR-002](../adr/ADR-002-module-communication.md) |
| One database, one owner per table | Normal transactions, with clear responsibility | [ADR-003](../adr/ADR-003-data-ownership.md) |

The trade-offs are in the [quality analysis](../quality-analysis.md). The targets for performance and biller outages have not been measured.

**How a payment works:** the fee, the checks and the hold are saved in one transaction. The biller is called outside any transaction. The result is then saved in a new transaction. If the biller does not answer, the payment becomes `Unknown`, the money stays held, and the biller is asked again after 1, 5 and 15 minutes.

## Design patterns (section 3)

| Pattern | Problem | Folder | Evidence |
|---|---|---|---|
| State | An illegal status change could move money twice | `backend/src/modules/payments/domain/` | [State](../patterns/state-payment-lifecycle.md) |
| Strategy | Three fee formulas, and more may come | `backend/src/modules/fees/domain/` | [Strategy](../patterns/strategy-fee-calculation.md) |

Both were refactored from a simpler version, and the same tests passed before and after: 61 for State and 16 for Strategy.

## Tests (section 4)

On the merged code, 341 tests of all modules passed with PostgreSQL 17.12, the same major version as in Docker Compose. One Redis test was skipped. Without PostgreSQL, as in CI, 104 tests are skipped and line coverage is 62.8%, below the 70% minimum. CI needs PostgreSQL before the database wallet can be merged.

| Hard case | Test result | Not proven |
|---|---|---|
| 1. Same payment twice | Passed, also after a rollback | Real audit records |
| 2. Biller answers after 12 seconds | Passed, 10 times faster | The message to the customer |
| 3. Biller refuses | Passed | The SMS, and the real AquaCo format |
| 4. Two payments, money for one | Passed | Several application instances |
| 6. Callback received twice | Passed | The callback endpoint |

These tests use the real login, wallet, fraud checks and settings. The biller, interaction log and audit records are fakes. They are in `payments.module.integration.spec.ts`.

**TDD:** payment idempotency has separate commits for the failing tests (`9433535`), the code (`994f8a0`) and the cleanup (`e8107ce`). See the [evidence](../tdd/payment-idempotency.md).

## Lessons about AI (section 6)

Person 3's Phase 2 prompt log has 15 entries: 10 accepted (7 of them with limitations or as partially complete), 4 fixed and 1 rejected.

- **Where it helped:** tests for rare situations, such as simultaneous callbacks and crashes. A test of failed saving also showed that the in-memory wallet can capture a payment twice.
- **Where it was wrong:** it recommended RabbitMQ when Person 4 had already built Redis. It wanted to reject a payment when the total changed, but the customer should confirm the new total. It also assumed that every TopUpNet callback contains our reference.
- **What we learned:** passing tests with fakes do not prove that the whole system works.

## Limitations (section 9)

- `PaymentsModule` is not connected to the running application, so `/payments` is not available yet.
- The database wallet stops the double capture that we found in the in-memory version. It is tested but not used by the running application yet, so exactly-once charging is not proven there.
- The biller adapters and the callback endpoint do not exist yet. Wrong login attempts are not limited. Reconciliation is a placeholder.
- Payments does not publish events, so customers get no messages about payments yet.
- Audit records, settings and notifications are kept in memory and are lost on restart.
- The deployment of Payments is not verified, and the deploy job on `main` has not run yet.
- Anyone can change the settings, because Person 4's endpoints do not use the login guard yet.
- Service fees exist in two places. We propose `fee_rules` as the only source, and Person 4 has not confirmed it.
- A Redis event is lost if its worker is down.
- Our migrations have not been tested in the PostgreSQL 17 Docker image or with the real biller and audit tables.

The full list is in [payments-integration.md](../payments-integration.md).
