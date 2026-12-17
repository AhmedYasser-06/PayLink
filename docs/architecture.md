# PayLink — Software Architecture

**Phase 1 | Architecture and Database Design | Version 1.0**

This document defines the initial architecture and the planned Phase 2 evolution of PayLink. It is a design specification, not an implementation or test report.

## 1. Scope and design basis

PayLink is a bill-payment backend with EGP wallets, ledger-based balances, configurable fees, agent commissions and simulated external billers. The architecture prioritizes financial correctness, modularity and maintainability for a four-student team.

Design references:

- *PayLink Year Work Project — Student Brief*, sections 2.2–2.7, 3.1–3.4 and 4.
- `docs/requirements.md` — requirements baseline prepared by Person 1 (aligned with this document on 2026-11-25).
- `docs/design/domain-class.puml` — Domain Class Diagram v0.4.
- `docs/design/erd.puml` — PostgreSQL ERD v1.1 (24 tables).

| Status | Meaning |
|---|---|
| **Mandatory** | Required by the assignment. |
| **Confirmed** | Selected by the team or explicitly agreed for this design. |
| **Proposed** | Recommended technical approach; subject to compatibility checks and team approval. |
| **Open** | Business or technical decision not yet resolved. |
| **Phase 2 plan** | Future implementation or evolution; not part of the Phase 1 executable skeleton. |

**Committed scope:** ElectroCo, AquaCo and TopUpNet; wallet top-ups, inquiries, payments, failed-payment refunds, fees, commissions, fraud checks, notifications, reconciliation and auditing. NetCo batch integration and refunds of completed payments remain deferred optional features; admin daily totals are optional and can be derived from existing data if selected. The internet fee rule remains configurable. No new payment states are introduced for optional features.

The assignment requires a layered or hexagonal modular monolith, at least six modules, a relational database with at least ten tables and migrations, at least twenty REST endpoints with OpenAPI, asynchronous processing, at least five justified design patterns, Docker and GitHub Actions. Phase 2 must evolve Notifications and Reconciliation and document at least three ADRs. These are delivery targets, not claims of current implementation.

## 2. Architecture decisions

This section is the Phase 1 version. The current decisions are in [docs/adr/](adr/).

### ADR-001 — Architecture style

**Status: Recommended — Layered Modular Monolith, pending final team approval.**

| Alternative | Advantages | Trade-offs |
|---|---|---|
| Layered Modular Monolith | Simple organization, natural NestJS module boundaries, local database transactions and manageable development effort. | Requires discipline to avoid large application services, ORM leakage and cross-module coupling. |
| Hexagonal Modular Monolith | Explicit ports and adapters isolate domain logic and external dependencies. | A strict implementation introduces more interfaces, mappings and abstractions than this project needs. |

The recommended approach uses one deployable core backend with business modules and layers within each module. Selective interfaces isolate external billers, notification providers and persistence where useful. The domain does not depend directly on HTTP clients or ORM-specific APIs. This preserves testability without requiring a port and adapter for every CRUD operation.

### ADR-002 — Module communication

**Status: Proposed implementation approach; Phase 2 evolution is mandatory.**

Synchronous calls through exported application services are used for operations requiring an immediate result or a shared financial transaction. Internal events and persisted scheduled work are proposed for independent side effects. Direct calls alone are simpler but would couple payment completion to notification delivery; broker-based communication from the start adds deployment and failure-handling complexity. The initial application should not require a message broker. Broker-based evolution is described in Section 10.

### ADR-003 — Data ownership

**Status: Proposed ownership model, based on confirmed PostgreSQL and the existing ERD.**

Use one PostgreSQL database with explicit logical table ownership. Separate databases would increase the complexity of atomic financial updates; unrestricted shared-table access would undermine module boundaries. The selected model allows a single local ACID transaction across participating modules through a shared transaction context while keeping writes under the owning module's control. Separate database schemas or services are not required.

These identifiers are reserved consistently for the three ADRs to be completed in Phase 2 under `docs/adr/`.

## 3. Technology stack and compatibility gate

| Component | Selection / proposal | Status and rationale |
|---|---|---|
| Backend | NestJS, TypeScript | Confirmed; modular structure, dependency injection and typed contracts. |
| Database | PostgreSQL | Confirmed; exact decimals, transactional locking and constraints needed by ERD v1.1. |
| Runtime and package manager | Node.js 24 LTS; npm with `package-lock.json` | Confirmed; used by the skeleton, the `node:24-alpine` Docker image and CI. |
| ORM and migrations | TypeORM + PostgreSQL driver; reviewed SQL migrations | Proposed; explicit transactions, row locking and custom constraints. Prisma or the existing data-access approach is acceptable if it provides equivalent guarantees. |
| Financial arithmetic | `decimal.js` or equivalent exact-decimal library | Proposed; JavaScript `number` is unsuitable for monetary arithmetic. Integer piasters are an alternative but require conversion around the current decimal model. |
| REST and API documentation | NestJS controllers; `@nestjs/swagger` | REST and OpenAPI mandatory; Swagger integration proposed to reduce documentation duplication. |
| Validation | `class-validator` with NestJS validation pipes | Proposed; reuse existing DTO validation if present. |
| Biller clients | Native `fetch` on compatible Node.js runtime; XML parser such as `fast-xml-parser` | Proposed; simple HTTP integration and XML handling without implementing a SOAP framework. Existing compatible HTTP client may be retained. |
| Scheduling and internal events | `@nestjs/schedule`, `@nestjs/event-emitter` | Proposed for initial Phase 2 monolith; persisted work recovery complements in-memory events. No Redis required. |
| Tests | Jest 30 with ts-jest; Supertest and k6 for load testing | Jest confirmed and running in CI; Supertest and k6 proposed for Phase 2. |
| Lint | oxlint (type-aware) | Confirmed; runs in CI. |
| Deployment and CI | Docker, Docker Compose, GitHub Actions | Mandatory; built and verified by Person 4 (see the compatibility gate below). |
| Broker and reliable event dispatch | RabbitMQ, background workers, transactional outbox | Proposed Phase 2 evolution only; not dependencies of the Phase 1 skeleton. |

**Compatibility gate (verified 2026-11-25).** The skeleton in `backend/` uses Node.js 24, NestJS 12.6, TypeScript 6.0, Jest 30 with ts-jest, oxlint and npm, with a committed `package-lock.json`. The Dockerfile builds on `node:24-alpine`, and Compose starts PostgreSQL 17 and then the app once the database is healthy. Clean dependency installation, build, lint, the first test and `docker compose up` (with `/health` returning `ok`) were verified on a clean clone, and the GitHub Actions pipeline is green on the `phase-1` tag. The ORM and migration tooling are still to be chosen in Phase 2 (TypeORM proposed). Disable ORM automatic schema synchronization for managed schemas and review PostgreSQL-specific constraints in migrations.

## 4. Layers and module boundaries

The application is organized by business module first, with layers inside each module where needed. Simple modules need not contain empty folders or generic repositories solely for architectural consistency. Each module must have its own package, its own tests and a clear public interface, as required by Section 3.1 of the assignment.

| Layer | Responsibility |
|---|---|
| Presentation | REST controllers, DTO validation, request identity and authorization, response mapping. |
| Application | Use-case orchestration, module calls, transaction coordination and scheduling. |
| Domain | Payment lifecycle, wallet invariants, fee calculation, fraud rules and normalized business contracts. |
| Infrastructure | PostgreSQL access, migrations, HTTP/XML integrations and messaging/provider implementations. |

```mermaid
flowchart TD
    Client[Customer / Agent / Admin / Support] --> API[Presentation: REST API]
    API --> App[Application: use cases and transactions]
    App --> Domain[Domain: business rules]
    App --> Infra[Infrastructure: persistence and external adapters]
    Infra --> DB[(PostgreSQL)]
    Infra --> Billers[Mock billers]
```

Arrows show runtime collaboration, not a requirement for the domain to import infrastructure. Domain rules remain free of external transport details. Suggested organization: `src/modules/<module>/{presentation,application,domain,infrastructure}` with each module's NestJS module definition; common transaction and configuration helpers and database migrations reside in shared infrastructure. Exact paths should follow the existing backend skeleton.

### 4.1 Responsibilities and ownership

| Module | Responsibilities and public operations (illustrative) | Owned tables |
|---|---|---|
| Accounts and Wallet | Account identity, verification, blocking, wallet creation, top-ups, `holdFunds`, `captureHold`, `releaseHold`, commission credit | `accounts`, `wallets`, `ledger_entries`, `fund_holds`, `top_ups` |
| Biller Catalog | Manage billers/services, required inputs, activation and lookup | `billers`, `biller_services`, `required_input_fields` |
| Payment Processing | `payBill`, idempotency, lifecycle, history, `applyBillerResult`, failed-payment refund | `payments`, `payment_status_history` |
| Biller Integration | Adapter selection, inquiry, submission, callbacks, query scheduling and response normalization | `biller_interactions` |
| Fees and Commissions | Fee strategies, promotions, gross fee recognition and commission records | `fee_rules`, `promotions`, `commissions`, `fee_income` |
| Fraud Checks | Block, velocity and limit validation through public module operations | No dedicated tables |
| Notifications | Templates, delivery, retry and undelivered status | `notifications`, `notification_templates` |
| Reconciliation | Import files, compare records, generate reports and flag differences | `settlement_files`, `settlement_entries`, `reconciliation_reports`, `reconciliation_report_files`, `reconciliation_differences` |
| Audit (supporting) | Append-only financial and administrative audit records | `audit_records` |
| Settings (supporting) | Validated runtime business configuration | `system_settings` |

The ownership mapping covers all 24 tables in ERD v1.1. Payment Processing coordinates financial workflows but must call Wallet to write the ledger and Fees and Commissions to record income and commissions. Reconciliation supplies evidence through the Payment Processing interface rather than updating payment statuses itself. Fraud rules obtain usage through a narrow read interface supplied by Payments (or receive the usage facts from the orchestrator), avoiding circular NestJS dependencies. Biller Integration forwards normalized results to the payment application handler; callbacks and scheduler entry points are wired at the application boundary, rather than making the adapter depend on Payment Processing internals.

Modules expose selected services through dependency injection. No internal HTTP calls or cross-module repository writes are required in the monolith. When an operation spans multiple modules, all writes use the same database transaction context. Read-only reporting may use approved queries or views without granting write ownership.

## 5. Financial correctness and payment processing

### 5.1 Ledger and funding rules

Each customer and agent owns exactly one EGP wallet; staff owns none. Wallet creation and account creation must enforce this invariant at commit. Self-payments use the customer's wallet; agent-assisted payments use the initiating agent's wallet, with the customer retained as beneficiary. A failed payment releases funds to the original funding wallet.

Wallet balances are calculated from the append-only ledger, never overwritten. `available_balance = SUM(available_delta)` and `held_balance = SUM(held_delta)` (empty sums are zero). The payment total is bill principal plus service fee. Stored money uses finite `NUMERIC(19,2)` values, rates use `NUMERIC(9,6)`, and calculations use exact decimal arithmetic. Decimal strings are recommended at API and persistence boundaries. Rounding mode remains open.

| Ledger operation | Available delta | Held delta |
|---|---:|---:|
| Top-up | +amount | 0 |
| Hold | -total | +total |
| Capture | 0 | -total |
| Release / failed-payment refund | +total | -total |
| Commission credit | +commission | 0 |

Both wallet balances must remain nonnegative. The ledger entry and required audit record commit together; no financial history is deleted or rewritten. Fee income records have their own required audit linkage.

### 5.2 Payment lifecycle (mandatory)

| From | Event | To |
|---|---|---|
| Initiated | Fraud checks pass and sufficient funds | FundsHeld |
| Initiated | Fraud checks fail or insufficient funds | Rejected |
| FundsHeld | Payment submission dispatched | SentToBiller |
| SentToBiller | Definitive confirmation | Completed |
| SentToBiller | Definitive refusal | Failed |
| SentToBiller | Applicable timeout expires | Unknown |
| Unknown | Definitive later confirmation | Completed |
| Unknown | Definitive refusal or authoritative reconciliation establishes nonreceipt | Failed |
| Failed | Hold released to original funding wallet | Refunded |

Completed, Rejected and Refunded are final. Accepted is a biller response, not a payment state. Unknown is never automatically refunded. Each transition is validated and recorded in `payment_status_history`, including the initial state. Failure reasons are preserved and exposed to support.

### 5.3 Transaction boundaries and concurrency (proposed implementation)

1. **Reserve:** atomically claim the account-scoped idempotency key, create the payment and initial history, lock relevant account and funding wallet rows, read current ledger sums and applicable usage, and validate fraud and balance rules. Reject with a recorded reason if checks fail; otherwise create one active hold, append the HOLD entry and its audit, and record FundsHeld. Commit before external communication.
2. **Dispatch:** claim submission work in a short transaction and persist SentToBiller and dispatch timing before the network call. Use the original stable PayLink reference. A crash between the persisted dispatch and the external call creates an uncertain dispatch; recovery must not assume the biller did or did not receive it.
3. **Resolve:** perform external communication without holding database locks. In a fresh short transaction, lock the payment and relevant wallet/account rows and check the current state before applying a normalized result. On confirmation, capture the hold and recognize income and commission as described below. On definitive refusal, record Failed, release the hold, append RELEASE and its audit, then record Refunded. Both Failed and Refunded history entries are retained even when the refund is completed in the same transaction. On timeout, record Unknown and retain the hold. TopUpNet Accepted leaves the payment in SentToBiller. Commit related financial writes and history atomically.
4. **Notify:** trigger or recover notification work from committed status history. Provider failures cannot roll back financial completion.

Use PostgreSQL `READ COMMITTED` with row locks (`SELECT ... FOR UPDATE`) as the recommended starting point. All wallet writers, including top-ups and commission credits, must follow the same protocol. Compute ledger sums in a fresh statement after acquiring the wallet lock. Serialize usage and velocity checks on the relevant account rows as well; a shared limit may span multiple funding wallets. Define a consistent global lock order (including stable ID ordering for multiple rows) across reservation, resolution, callback and refund paths and retry deadlocked transactions safely. All participating repositories must use the same transaction-specific manager/client. No biller or notification network call should be made inside a financial transaction.

Important ERD safeguards to implement in migrations and transactional services:

- Globally unique PayLink reference and `UNIQUE(initiator_account_id, idempotency_key)`; duplicate requests retrieve the original payment without another hold or submission. Different accounts may reuse the same key. Conflict handling for the same key with changed payload remains a proposed policy.
- Composite foreign keys enforce funding-wallet ownership and biller/service consistency; enforce customer/agent/staff type and ownership rules at commit.
- One hold per payment; partial unique indexes allow one HOLD and at most one CAPTURE **or** RELEASE per hold. Amount, wallet and payment associations must agree.
- One commission and one fee-income record per payment, one credit per top-up, and unique audit/ledger links as specified in the ERD.
- Generated payment total, amount/sign/type checks, restricted deletion, immutable financial fields and guarded status transitions. Aggregate balance checks and cross-table invariants need transactional enforcement; ordinary row CHECK constraints are insufficient.

### 5.4 Atomic fee income and agent commission

On definitive success, the completion transaction locks the payment and the required wallet rows. Wallet captures the full reserved total by appending CAPTURE. Fees and Commissions records gross fee income equal to the stored service fee and its audit record. If the initiator is an agent, calculate commission using the configured rate (default 40% of service fee) and exact decimal arithmetic; Wallet appends a COMMISSION entry with positive available delta to the agent's wallet and an audit record. Fees and Commissions records the applied rate and amount in `commissions`, referencing that ledger entry and payment. Record Completed and its history in the same transaction. All operations commit or roll back together, and uniqueness/state guards prevent repeating them on a duplicate response. The commission is not credited on failure or rejection; the zero-value commission recording policy remains open. Gross income and commission are separate records (net fee income is their difference). For example, a 350 EGP bill with a 2.50 EGP fee reserves 352.50 EGP and, for an agent-assisted success at the default rate, credits 1.00 EGP commission.

### 5.5 Configurable business rules

| Rule | Initial default / interpretation |
|---|---|
| Customer daily limits | Basic 5,000 EGP; verified 30,000 EGP. Daily usage includes principal plus service fee (confirmed). Agent limit attribution/tier open. |
| Single-payment limits | 5–10,000 EGP, subject to service constraints; principal versus fee-inclusive basis open. |
| Electricity/water fee | 2.50 EGP fixed. |
| Mobile top-up fee | 1.5%, minimum 1 EGP. |
| Internet fee | 2 EGP up to 200 EGP; 4 EGP above. |
| Promotion | Active configured promotion overrides the standard fee to zero. |
| Commission | 40% of service fee on completed agent-assisted payments. |
| Velocity | More than five payments in 60 seconds triggers a ten-minute block; exact attempt-counting and triggering rule open. |
| Live response / callback | 10 seconds initial live response; TopUpNet 15 minutes from Accepted (confirmed). |
| Unknown retries | Three status queries at +1, +5 and +15 minutes from entering Unknown. |
| Notification retries | Three retries after failed SMS/email delivery, then Undelivered. |

Load business defaults from `system_settings`, `fee_rules` and `promotions`, not hard-coded application logic. Admin changes are validated and audited without requiring redeployment. Historical payment amounts and charged fees remain unchanged. Permanent blocks and temporary blocks are independently enforced. Exact limit accounting and policy timing remain team decisions.

## 6. Biller integration architecture

This section defines the biller integration design in full. Payment Processing depends on the `BillerAdapter` contract. Biller Integration selects a registered adapter using `billers.adapter_key`, translates protocols, normalizes responses and handles callback parsing and status-query scheduling. The adapter does not modify wallet balances or payment states directly.

```plantuml
@startuml PayLinkIntegrationDesign
skinparam classAttributeIconSize 0
interface BillerAdapter {
  + inquire(inputs : Map) : Decimal
  + submitPayment(payment : Payment) : BillerPaymentResponse
  + queryPayment(paymentReference : String, billerReference : String [0..1]) : BillerPaymentResponse
}
class ElectroCoAdapter
class AquaCoAdapter
class TopUpNetAdapter {
  + parseCallback(payload : String) : BillerCallback
}
class IntegrationPolicy {
  - liveTimeoutSeconds : Integer
  - topUpNetCallbackTimeoutMinutes : Integer
  - retryIntervalsMinutes : List
  + calculateCallbackDeadline(acceptedAt : DateTime) : DateTime
}
class BillerPaymentResponse <<value object>> {
  - outcome : BillerOutcome
  - billerReference : String [0..1]
  - refusalCode : String [0..1]
  - refusalReason : String [0..1]
}
class BillerCallback <<value object>> {
  - paymentReference : String [0..1]
}
BillerAdapter <|.. ElectroCoAdapter
BillerAdapter <|.. AquaCoAdapter
BillerAdapter <|.. TopUpNetAdapter
BillerPaymentResponse <|-- BillerCallback
BillerAdapter ..> BillerPaymentResponse : returns
TopUpNetAdapter ..> BillerCallback : parses
note right of IntegrationPolicy
  Values loaded from system_settings.
  Defaults: 10 s, 15 min, [1, 5, 15] min.
end note
@enduml
```

| Adapter | Protocol and responsibility |
|---|---|
| ElectroCoAdapter | REST/JSON, electricity inquiry by meter number, immediate confirmation or refusal, typically under one second. |
| AquaCoAdapter | SOAP-style XML over HTTP, water inquiry, typically 2–4 seconds; translate field names and error codes, including refusal of amounts above the bill. |
| TopUpNetAdapter | REST/JSON, mobile top-up; Accepted initial response and later success/failure callback. |

A simple factory or adapter registry is sufficient. A new biller should require only its integration implementation and configuration. The mandatory ElectroCo API v2 change in Phase 2 (renamed fields, pounds-to-piasters conversion and request signing) must be absorbed by the ElectroCo adapter, not by the core payment, fee or ledger modules. Mock endpoints and failure scenarios are required; one mock application with independently controlled biller implementations or separate mock containers are both acceptable proposals, subject to DevOps agreement.

### 6.1 Normalized responses and callback correlation

`BillerPaymentResponse` carries the outcome, optional external reference and refusal code/reason. `BillerCallback` adds the PayLink payment reference where available. A callback must identify an existing payment by its PayLink reference or an unambiguous biller-scoped reference. Verify the source biller and the identifiers; if both are provided they must be compatible. When a PayLink reference matches and its stored external reference is absent, the reported external reference may be established only after validating the source and absence of conflicts. Unmatched, conflicting or malformed callbacks must be logged without financial effects. Malformed payloads that cannot be normalized can be recorded in the audit log. Callback authentication is pending contract approval.

On each valid callback, lock and re-read the payment before applying an allowed transition. Record duplicate callbacks as separate `biller_interactions` log entries with the duplicate flag, but do not repeat status transitions, captures, releases, fee income or commissions. Conflicting terminal results are logged for support; they cannot reopen a final payment. Persist the normalized interaction and related financial effects atomically when applying a result. Refusal must provide a meaningful normalized reason; `NO_RESPONSE` is never definitive refusal. The current outcome enum has `ACCEPTED`, `CONFIRMED`, `REFUSED`, `NO_RESPONSE`. Pending or temporarily missing query responses are non-final; their exact normalized representation is open pending the mock-biller contract (see Section 12).

### 6.2 Timeouts, retries and recovery

- **Initial submission:** no response within the configured 10-second timeout causes `SentToBiller -> Unknown` with funds held.
- **TopUpNet:** `ACCEPTED` leaves the payment in `SentToBiller`. Record acceptance time and the configurable callback deadline (15 minutes after acceptance by default). If no final callback arrives by that deadline, enter Unknown.
- **Customer communication is mandatory:** when a payment times out and enters Unknown, inform the customer that it is still being processed and that no definitive failure has been established (Hard Case 2). The delivery channel alone is open; return the processing status for payment/status requests and ensure the agreed customer-facing communication mechanism is implemented. The Unknown transition is available in status history for notification recovery.
- **Three status-query retries:** while the payment remains Unknown, re-query the original payment at +1 minute, +5 minutes and +15 minutes, measured from `unknown_at`, not from the preceding retry. Stop early if definitively resolved. After the third unresolved query, await reconciliation or a later valid result. These are status queries, not new payment submissions.
- Retain the hold until definitive confirmation or refusal. An ambiguous query result, timeout or incomplete settlement file cannot justify refunding an Unknown payment.

For the initial monolith, a proposed database-backed scheduler scans `payments` for dispatch/deadline work and Unknown retries; `biller_interactions` records retry numbers and results. It also recovers work from persisted records after restart. Use non-overlapping execution and short transactional claims; do not depend on in-memory timers for financial recovery. A FundsHeld payment not yet dispatched may be claimed for submission; an uncertain dispatch must be queried/reconciled using the original reference rather than blindly resubmitted. A late result, callback and scheduled query may race, so all use the same guarded payment resolution operation. The existing schema does not explicitly distinguish an in-progress retry claim from a finished query. Before implementing crash-safe claim/recovery, validate the persistence design; a minimal claim marker or equivalent durable work record may be necessary in a later migration. No such change is approved in this document.

## 7. Notifications

SMS and push messages for completed and failed payments are mandatory (FR-22); failure messages include a clear reason. Informing the customer of an Unknown payment's processing status is also mandatory (Section 6.2). The notification recipient is the payment's beneficiary. The channel for Unknown remains open.

Notification delivery is independent of the financial transaction. After commit, an internal event can trigger creation/delivery of the required messages. Persist the rendered message, template reference where used, delivery status, retry count and next retry time in the existing notification tables. The `UNIQUE(history_id, channel)` constraint prevents duplicate logical messages; the status history relationship identifies the exact triggering transition. A scheduler can recover missing notification records from committed status history and process persisted pending deliveries if an in-memory event is lost. For failures, use the Failed event even when Refunded is written in the same transaction; do not emit a duplicate failure message for the refund transition.

Failed SMS or email delivery is retried three times using the configurable default, then marked `UNDELIVERED`; the payment remains completed or otherwise financially resolved. Push retry details are not specified by the brief. Provider calls take place outside financial transactions. Mock providers with controllable failures are proposed for the assignment. A crash around external message delivery can cause a repeat delivery attempt; database uniqueness prevents duplicate logical records, not guaranteed exactly-once external delivery.

## 8. Reconciliation and audit

The Reconciliation module imports daily settlement files, compares external records with PayLink payments and produces a report of differences. It owns the five reconciliation tables and does not write payment or ledger tables directly.

A scheduled nightly reconciliation job will process the available settlement files for the relevant business date, compare them with PayLink payment records, and generate and persist reconciliation reports and differences for support review. It follows the matching, deduplication and financial-state rules below. The job is part of the planned initial Phase 2 monolith; the scheduling technology remains proposed, and the exact execution time and business-day boundary remain open.

- Deduplicate exact file imports by `(biller_id, business_date, content_hash)`; identical files on different business dates remain valid.
- Preserve each external line, including repeated references. Prefer PayLink's payment reference and verify the source biller. If absent, use an unambiguous biller-scoped external reference. If both are provided, verify compatibility; validate principal amount in EGP, relevant settlement period and absence of conflicts. Never match by amount alone. The external payment reference is intentionally not an FK, so unmatched entries can be retained and reported. The exact file reference contract is proposed, not assumed to be provided by the brief.
- An authoritative positive match may resolve an Unknown payment to Completed through Payment Processing. Only complete authoritative evidence establishing nonreceipt or definitive refusal permits Unknown to become Failed and then Refunded via hold release. The definition of settlement completeness remains open. Uncertain, inconsistent or unmatched records are flagged.
- **Hard Case 7:** a payment recorded as Failed (or already Refunded) but present in the biller's settlement file is a reconciliation discrepancy for support review. Do not introduce a Failed/Refunded-to-Completed transition, automatically re-charge the customer or reverse a final state. Preserve the report and evidence for a separate approved resolution policy if needed.

Audit records are append-only and capture who (account or system actor), when, why and target. Financial movements and fee recognition are audited atomically with their records. Admin actions, including catalog, fee and limit changes, are audited in the same transaction as the change. Retain both payment status history and biller interaction history; they serve different purposes and support investigation by reference.

## 9. Design patterns (Phase 2 implementation plan)

At least five distinct, justified patterns are mandatory. The following six are proposed; no claim is made that they have already been implemented.

| Pattern | Module | Problem and intended solution |
|---|---|---|
| Adapter | Biller Integration | REST/JSON, XML and callback providers differ. Normalize them behind BillerAdapter, isolating ElectroCo v2. |
| Factory | Biller Integration | Select the configured adapter without protocol-specific branching in payment orchestration. A small factory/registry is enough. |
| Strategy | Fees and Commissions | Fixed, percentage and tiered fee formulas vary. Encapsulate each calculation; apply the promotion override before charging. |
| State | Payment Processing | Illegal transitions could cause double charges or refunds. Encapsulate allowed state-dependent actions and enforce the exact lifecycle. A status enum alone does not constitute the full State pattern. |
| Chain of Responsibility | Fraud Checks | Account blocking, velocity and amount/limit checks must run consistently. Use a short chain of validation rules with clear rejection reasons. |
| Observer | Notifications | Delivery should not couple to payment execution. Publish committed status events for interested handlers, backed by persisted recovery. |

Keep pattern implementations small and focused. Phase 2 must document each applied pattern's problem, code before refactoring, actual AI prompt and answer, critique and final code, plus the repository location. Preserve genuine TDD commit evidence for at least three features.

## 10. Phase 2 architecture evolution

This section is the Phase 1 proposal. The team now uses Redis instead of RabbitMQ; see [ADR-002](adr/ADR-002-module-communication.md).

For architecture and implementation readiness, Phase 1 requires the design pack and DevOps foundation (empty application and database, initial CI). These are not the complete Phase 1 submission: the Requirements Pack and Prompt Log are also mandatory deliverables under Section 4 of the assignment. Phase 2 first implements the working modular monolith described above. The assignment then requires evolving Notifications and Reconciliation to an event-driven or service-based style. The following is a proposed incremental plan, not a Phase 1 dependency decision.

```mermaid
flowchart LR
    Core[Core NestJS backend] -->|Committed events / work| Broker[RabbitMQ - proposed]
    Broker --> N[Notification worker]
    Broker --> R[Reconciliation worker]
    R -->|Resolution evidence / request| Core
    Core --> DB[(Shared PostgreSQL)]
    N --> DB
    R --> DB
```

Use the same repository and PostgreSQL database with existing logical data ownership. Suggested messages are `PaymentCompleted`, `PaymentFailed`, `PaymentUnknown` where needed for the agreed communication channel, and `SettlementFileReceived` or `ReconciliationRequested`. A reconciliation worker submits evidence through a defined Payment Processing command/message interface; the core remains the only owner of financial transitions. No distributed transaction is introduced into the wallet/payment path.

RabbitMQ is proposed over Kafka because the workload is background task delivery, not large-scale event streaming. If the team selects another broker or equivalent service split, the same ownership and idempotency rules apply. Background workers and RabbitMQ would run in Compose only after the initial monolith is implemented. Use durable queues, acknowledgement after persisted handling, bounded redelivery and idempotent consumers. A broker alone cannot make database commits and event publication atomic.

A small transactional outbox is a proposed Phase 2 reliability improvement: write an event record in the same transaction as the business change; a publisher sends committed records and retries failed publication. Broker acknowledgement/confirm handling and consumer deduplication are required because messages may be delivered more than once. This may add one infrastructure table through a reviewed Phase 2 migration. It is not part of the current 24-table ERD or a mandatory Phase 1 component. Consider the simplest reliable approach when the team implements the evolution. ADR-002 records communication alternatives and trade-offs; ADR-003 retains logical ownership.

## 11. Quality attributes, verification and deployment

The architecture supports the following targets. They are verification plans, not measured results.

| Quality attribute | Required target | Architectural support and verification plan |
|---|---|---|
| Correctness | Zero double charges and negative balances | PostgreSQL constraints, row locks, exact decimals and atomic ledger/state updates; run duplicate and concurrent payment tests on real test PostgreSQL. |
| Performance | 100 payments/second sustained for one minute | Short transactions, indexed ledger and payment queries, bounded biller work; run a reproducible load test. Define acceptance vs completion throughput with the TA because TopUpNet is asynchronous; report both where feasible. |
| Resilience | One biller outage does not stop other billers | Enforce timeouts, separate or bound concurrency by biller, recover persisted work, isolate notification failures; test an outage while other billers receive requests. |
| Modifiability | New biller affects only integration and configuration | Common adapter contract and selection registry; demonstrate new mock biller and ElectroCo v2 changes without modifying core modules. |
| Auditability | 100% of money movements audited | Required audit links and atomic financial/admin records; verify linkage and who/when/why in integration tests. |
| Testability | Above 70% domain line coverage for final grading | Unit tests for rules, integration tests for PostgreSQL and API, automated tests for all eight hard cases; report CI coverage. Above 70% also satisfies the brief's at-least-70% NFR. |

Index ledger wallet lookups, payment references, account/time usage queries, Unknown/callback deadlines, interaction history, notification retries and settlement references as indicated by ERD v1.1; validate query plans and add indexes only when needed. Do not add Redis caches, sharding or editable balance columns before measuring the actual workload. Document performance, availability and modifiability trade-offs in the Phase 2 quality analysis.

### Mandatory hard-case verification plan

| # | Test scenario | Required result |
|---|---|---|
| 1 | Duplicate payment request | One payment and charge; return original result. |
| 2 | ElectroCo responds after 12 seconds | Unknown after timeout; customer informed payment is being processed; funds stay held pending definitive resolution. |
| 3 | AquaCo refuses | Failed history recorded, release to original funding wallet, Refunded history recorded, clear SMS refusal reason. |
| 4 | Concurrent payments, balance sufficient for one | One succeeds, one rejected; no negative balance. |
| 5 | SMS provider down | Payment completes; SMS retries and is eventually marked undelivered if failure persists. |
| 6 | Duplicate TopUpNet success callback | Financial effects occur once; duplicate ignored and logged. |
| 7 | Failed payment listed in settlement file | Flag discrepancy for support; no illegal transition. |
| 8 | Add a biller | Only integration and configuration change. |

Phase 1 requires a private protected-main repository, pull-request review, Dockerfile/Compose starting the empty application and PostgreSQL, and GitHub Actions building, linting and running at least one test on every push. Person 4 owns the foundation and verifies a clean clone and green `phase-1` tag. The Phase 2 pipeline must additionally run all tests, publish coverage, build images and deploy locally on main with a health check and documented rollback. Store reviewed database migrations in the repository; avoid destructive rollback of financial records. Provide OpenAPI documentation for at least twenty REST endpoints, the required deployment comparison against two cloud alternatives, a README, final report and demo. Phase 1 startup and pipeline results are recorded in the compatibility gate (Section 3); no performance result is asserted yet.

## 12. Risks, unresolved decisions and document alignment

| Risk / open decision | Required action or mitigation |
|---|---|
| Authentication and authorization | Login and role-based access are required by the scenario. Local JWT with secure password hashing is a proposal; external identity is an alternative. Do not add credentials to the ERD until the team agrees. Validate ownership and roles at application boundaries. Confirm callback authentication with the mock contract. |
| Agent daily limit and verification | Keep the applicable account, agent tier/limit and attribution open. Fee-inclusive daily usage and agent-wallet funding are already confirmed. |
| Daily usage and velocity semantics | Confirm time zone/reset boundary, counted payment states/attempts and the exact sixth-attempt rule. Serialize checks for the applicable account, including active reservations as proposed in the ERD; do not count callbacks or status queries as new payments. |
| Single-payment limit | Confirm principal versus fee-inclusive basis. |
| Monetary rounding and commissions | Confirm rounding mode, when the applied commission rate is selected if configuration changes during processing, and zero-value commission recording. The current ERD proposes skipping zero-value credits. |
| Catalog and promotions | Confirm whether inactive services can exist without a fee rule, whether multiple billers may have concurrent promotions and the exact promotion end boundary. Current ERD retains one fee rule per service. |
| Agent cash top-ups | Confirm how cash settlement with agents is represented; preserve existing top-up and ledger requirements without inventing a settlement workflow. |
| Idempotency misuse | Confirm behavior for same initiating account/key with different request data; proposed conflict response without new charge. |
| Biller query semantics and correlation | Confirm external reference uniqueness, pending/not-found normalized outcomes, settlement reference format and authoritative settlement completeness. Do not interpret uncertain responses as refusal. |
| Unknown customer communication | Mandatory processing message confirmed; only its delivery channel remains open. |
| Tooling and deployment | Runtime, package versions, test and lint tooling are confirmed (Section 3). Confirm ORM, scheduler and mock-biller layout in Phase 2. RabbitMQ/outbox/workers remain proposed Phase 2 improvements. |
| Performance and retries | Define throughput metric with TA; confirm durable claim/recovery approach and verify under crash/concurrency tests. |

**Design-file impact:** Domain Class Diagram v0.4 and ERD v1.1 already provide the necessary structures for the confirmed rules. No immediate structural changes are required. The domain notification note should eventually explicitly mention the mandatory Unknown processing message, matching the ERD's existing note; this is a documentation alignment issue, not a new class. Two genuine conditional implementation gaps remain: the normalized enum may need an additional non-final outcome once query semantics are agreed, and durable retry claims may need a small persistence extension if they cannot be represented safely by the existing columns. Authentication may similarly require a credential attribute after approval. These are not authorized schema changes now.

**Requirements alignment (done 2026-11-25):** `requirements.md` now reflects the confirmed idempotency scope, release to the original funding wallet, fee-inclusive daily limits, agent funding, the TopUpNet callback deadline and retry offsets, the mandatory Unknown message, clear failure notifications and safe reconciliation rules (US-10, US-12, US-13/14, US-17/18, US-22, US-26, and Section 5). The behavioral diagrams were aligned with the same rules; their assumptions and resolved questions are listed in `docs/design/README.md`. Person 3 maintains the architectural and database design; Person 4 maintains the delivery foundation.

This architecture avoids full microservices, Kubernetes, multiple databases, distributed financial transactions and unnecessary caching. Its core objective is a correct, demonstrable payment system with a small, justified evolution path. The design has not been implemented or tested as part of this document, and no other project file has been modified.
