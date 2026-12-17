# ADR-001: Architecture Style

| | |
|---|---|
| Status | Accepted by the team |
| Author | Person 3 |
| Updated | 2026-12-17 |

## Context

Four students build PayLink in a few weeks. A payment changes the payment, wallet, fee and audit records together, and these changes must all succeed or all fail. The assignment requires a layered or hexagonal modular monolith.

## Options

| Option | Advantages | Disadvantages |
|---|---|---|
| **Layered modular monolith** | Simple to build and deploy. One database transaction can cover several modules. | Modules can become tightly coupled if developers are careless. |
| Hexagonal modular monolith | Business rules are fully isolated and easy to test. | More interfaces and mapping code, also where nothing will ever be replaced. |
| Microservices | Services scale and deploy separately. | A payment would need a distributed transaction. Too much infrastructure for this team. The assignment does not allow it as the starting style. |

## Decision

We use a **layered modular monolith**: one application, split by business module, with presentation, application, domain and infrastructure layers inside a module.

We borrow one idea from the hexagonal style. Payments reaches the wallet, biller, audit and settings through interfaces, because other team members build them and their details will change. Inside a module, the application layer uses its repositories directly.

## Consequences

- A payment and its financial records can share one transaction.
- The domain rules for payments and fees do not depend on NestJS or TypeORM, so they are tested without a database.
- The application layer depends on TypeORM. Replacing it would mean changing that layer. We accept this.
- The whole application is deployed and restarted together.
- Nothing enforces the module boundaries automatically. Pull-request reviews must check them.

## Current state

| Part | State |
|---|---|
| Payments and Fees | Built in layers under `backend/src/modules/` |
| Accounts, Wallet and Fraud | Built in `backend/src/accounts-wallet/`, as a flat folder with data in PostgreSQL |
| Events, Notifications, Audit and Settings | Built in their own folders under `backend/src/`, with in-memory data |
| Biller Catalog, Biller Integration and Reconciliation | Not in the repository yet, except a placeholder reconciliation worker |
| Running application | Contains health, notifications, audit and settings. `PaymentsModule` is not registered yet |
