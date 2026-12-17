# Payments Integration Status

Checked on 2026-12-17 against `origin/main` (`a2b880e`), which includes Person 4's work.

The Payments and Fees code is packaged as `PaymentsModule`, but it is **not part of the running application yet**. The interfaces it needs are in `backend/src/modules/payments/application/payment-ports.ts`.

## What each person needs to provide

| Person | Available now | Still needed |
|---|---|---|
| 1 | Wallet and fraud checks, in memory | See "Wallet problem" below. Also UUID IDs, agent registration, tables `accounts`, `wallets`, `fund_holds`, `ledger_entries`, and a login guard that sets `request.account.id` |
| 2 | Nothing pushed | Biller adapters with `submitPayment` and `queryPayment`; tables `billers`, `biller_services`, `biller_interactions`; the callback endpoint, which calls `PaymentFollowUpService.handleCallback` |
| 4 | Event bus, notifications, audit and settings, in memory; Docker, CI and Swagger | Table `audit_records` with UUID IDs, saved in our transaction; the shared TypeORM connection; PostgreSQL in CI with `TEST_DATABASE_URL`; `PaymentsModule.register([...])` in `AppModule`; an event for `Unknown` payments; a setting for the 15-minute callback limit |

**Settings:** the commission rate, biller timeout and query times are available. Person 4 owns the settings. We propose that service fees come only from the `fee_rules` table, and Person 4 must confirm this.

**Events:** Payments does not publish `payment.completed` or `payment.failed` yet. These events need the biller's name, which Person 2's catalog must provide.

**To confirm with Person 2:** does every TopUpNet callback include our PayLink reference? If not, we need another safe way to find the payment.

## Wallet problem

The wallet must save its entries in the same database transaction as the payment, with at most one hold and one capture or release per payment.

The current wallet cannot do this, and neither can the current audit log. In a temporary test, the audit step failed while a payment was being completed. The payment was rolled back, but the wallet kept the capture. When the biller's confirmation arrived again, **the same payment was captured twice**, using money held for another payment.

## Migration order

1. `accounts`, `wallets`, `billers`, `biller_services`, `audit_records`
2. `CreatePaymentsAndFees1797440814588`
3. `fund_holds`, `ledger_entries`, `biller_interactions`
4. `CreateCommissions1797440815588`

A temporary test confirmed that this order works. It also showed that a `ledger_entries` migration with today's timestamp fails, because TypeORM then runs it after step 4. When that migration exists, rename the commissions migration to a later timestamp. Step 1 migrations need earlier timestamps than step 2.

## Hard cases

Tests: `backend/src/modules/payments/payments.module.integration.spec.ts`. They use HTTP, PostgreSQL 18.6 and Person 1's wallet and fraud code. The login, biller, interaction log, audit and settings are fakes.

| Case | Result | Not covered |
|---|---|---|
| 1. Same payment twice | Passed | One charge after a crash or rollback |
| 2. Answer after 12 seconds | Passed, with times 50 times shorter | Message to the customer (Person 4) |
| 3. Biller refuses | Passed | SMS (Person 4), the real AquaCo format (Person 2) |
| 4. Two payments, money for one | Passed | Several application instances |
| 6. Callback received twice | Passed | Callback endpoint and real log (Person 2) |

Cases 5, 7 and 8 belong to other modules. PostgreSQL 17 is not tested, because Docker is not installed on the development machine.
