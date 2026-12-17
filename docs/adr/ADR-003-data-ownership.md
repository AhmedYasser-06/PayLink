# ADR-003: Data Ownership

| | |
|---|---|
| Status | Proposed. Used for the Payments and Fees tables |
| Author | Person 3 |
| Updated | 2026-12-17 |

## Context

The design has 25 tables shared by several modules. If every module can write every table, nobody can guarantee rules such as "a wallet never goes below zero". A completed payment must also save its status, the wallet capture, the fee income and the commission together.

## Options

| Option | Advantages | Disadvantages |
|---|---|---|
| **One database, one owner per table** | Normal transactions and foreign keys work across modules. | The database does not stop a module from writing another module's table. |
| One database, any module writes any table | Fastest to write. | Rules are repeated or forgotten, and changes break other modules. |
| One database per module | Strongest separation. | No shared transaction or foreign keys. Payments would need a distributed solution. |

## Decision

We use **one PostgreSQL database, and each table has one owning module**. Only the owner writes to it. Other modules call the owner, and pass their transaction when the changes must be saved together.

| Module | Tables | Migration |
|---|---|---|
| Payment Processing | `payments`, `payment_status_history` | Built |
| Fees and Commissions | `fee_rules`, `promotions`, `commissions`, `fee_income` | Built |
| Accounts and Wallet | `accounts`, `wallets`, `sessions`, `ledger_entries`, `fund_holds`, `top_ups` | Built |
| Biller Catalog | `billers`, `biller_services`, `required_input_fields` | Missing |
| Biller Integration | `biller_interactions` | Missing |
| Notifications | `notifications`, `notification_templates` | Missing |
| Reconciliation | `settlement_files`, `settlement_entries`, `reconciliation_reports`, `reconciliation_report_files`, `reconciliation_differences` | Missing |
| Audit (Person 4) | `audit_records` | Missing |
| Settings (Person 4) | `system_settings` | Missing |

Fraud Checks owns no tables. Notifications, Audit and Settings have code, but they keep their data in memory until their tables exist.

The workers in [ADR-002](ADR-002-module-communication.md) do not use the database yet. They should use this database with the same owners. A separate database for each worker would be safer to change, but the reports need payment data and the project does not need that cost.

## Consequences

- PostgreSQL protects important rules directly, such as one payment per idempotency key and one commission per payment.
- Foreign keys between modules fix the order of the migrations. The order is in [payments-integration.md](../payments-integration.md).
- Payments stores the IDs of records in other modules. It copies a value only when later changes must not affect the payment, such as the commission rate.
- Ownership is a team rule, checked in reviews. Separate database users could enforce it later.
- The database is a single point of failure for all modules.

## Current state

Fee values exist in two places: our `fee_rules` table and Person 4's settings. We propose `fee_rules` as the only source, because it allows a different fee for each service. Person 4 has not confirmed this yet. Payments ignores the fee values in the settings, so a fee changed there does not affect payments.

The Payments, Fees, Accounts and Wallet migrations were tested together on PostgreSQL 17.12, with small stand-ins for the biller and audit tables. PostgreSQL 17 is the official version. They have not been tested with the real biller and audit tables or in the Docker image.
