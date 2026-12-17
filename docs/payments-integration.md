# Payments Integration Status

Checked on 2026-12-17 against `origin/main` (`a2b880e`), which includes Person 4's work.

The Payments and Fees code is packaged as `PaymentsModule`, but it is **not part of the running application yet**. The interfaces it needs are in `backend/src/modules/payments/application/payment-ports.ts`.

## What each person needs to provide

| Person | Available now | Still needed |
|---|---|---|
| 1 | Accounts, login, wallet and fraud checks, stored in PostgreSQL | Nothing for Payments. `AccountsWalletModule.register([...])` must be added to `AppModule` with `PaymentsModule` |
| 2 | Nothing pushed | Biller adapters with `submitPayment` and `queryPayment`; tables `billers`, `biller_services`, `biller_interactions`; the callback endpoint, which calls `PaymentFollowUpService.handleCallback` |
| 4 | Event bus, notifications, audit and settings, in memory; Docker, CI and Swagger | Table `audit_records` with UUID IDs, saved in our transaction (`ACCOUNTS_AUDIT` and `AUDIT`); the shared TypeORM connection; PostgreSQL in CI with `TEST_DATABASE_URL`; both modules in `AppModule`; the variables `ADMIN_EMAIL`, `ADMIN_PASSCODE` and `ADMIN_PHONE` for the first admin; an event for `Unknown` payments; a setting for the 15-minute callback limit |

**Settings:** connected inside `PaymentsModule` through `PaymentSettings`, which reads Person 4's settings and refuses unsafe values, such as a biller timeout of 0. With such a value, new payments stop with an error until it is corrected. The 15-minute callback limit is fixed in our code until the settings include it. The fee values in the settings are not used: we propose that service fees come only from the `fee_rules` table, and Person 4 must confirm this.

**Events:** Payments does not publish `payment.completed` or `payment.failed` yet. These events need the biller's name, which Person 2's catalog must provide.

**To confirm with Person 2:** does every TopUpNet callback include our PayLink reference? If not, we need another safe way to find the payment.

## What can be connected now

| Part | Possible now | Missing |
|---|---|---|
| Settings | Done, in `PaymentsModule` only | The 15-minute callback limit. Changes are lost on restart, and anyone can make them without a login |
| Events | Partly: `payment.completed` and `payment.failed` after the commit | The biller's name, and an event for `Unknown` |
| Audit | No | Its records have IDs such as `aud-1` and are in memory, but every ledger entry and fee income needs the UUID of a saved audit record |
| Wallet and login | Done, in `PaymentsModule` and `AccountsWalletModule` only | The database connection and the audit table |
| Reconciliation | No | The worker is a placeholder that always reports 0 differences |

## Wallet problem: solved in the module, not yet in the application

The earlier in-memory wallet could capture one payment twice after a rollback. The wallet now saves its entries in the payment's transaction, and PostgreSQL allows only one hold and one capture or release per payment. The same failure is now a permanent test, and the payment is charged once.

The running application does not use this wallet yet. The old in-memory wallet in `wallet-ledger.ts` remains only because Person 4's audit test uses it.

## Coverage in CI

Without PostgreSQL, 104 tests are skipped and line coverage is 62.8%. **The pipeline will fail**, because it needs 70%. With PostgreSQL it is 93.2%.

## Deployment

Not verified for Payments. `PaymentsModule` is not in `AppModule`, and the application does not run any migration. Person 4 tested the deploy scripts on their own computer. The deploy job on `main` has not run, because the team has no self-hosted runner yet.

## Migration order

1. `CreateAccountsAndWallets1797440814000`, then `billers`, `biller_services`, `audit_records`
2. `CreatePaymentsAndFees1797440814588`
3. `CreateLedger1797440815000`, and `biller_interactions`
4. `CreateCommissions1797440815588`

A temporary test confirmed that our four migrations run and undo in this order. New migrations for `billers`, `biller_services` and `audit_records` need a timestamp between steps 1 and 2. With today's timestamp they run too late and step 2 fails.

## Hard cases

Tests: `backend/src/modules/payments/payments.module.integration.spec.ts`. They use HTTP, PostgreSQL 17.12, the real login, accounts, wallet, fraud checks and settings. The biller, interaction log and audit records are fakes.

| Case | Result | Not covered |
|---|---|---|
| 1. Same payment twice | Passed, also after a rollback | Real audit records |
| 2. Answer after 12 seconds | Passed, with times 10 times shorter | Message to the customer (Person 4) |
| 3. Biller refuses | Passed | SMS (Person 4), the real AquaCo format (Person 2) |
| 4. Two payments, money for one | Passed | Several application instances |
| 6. Callback received twice | Passed | Callback endpoint and real log (Person 2) |

Cases 5, 7 and 8 belong to other modules.

**PostgreSQL 17:** all 341 tests passed on a temporary PostgreSQL 17.12 server on Windows on 2026-12-17, with no compatibility problems. The `postgres:17-alpine` image in Docker Compose is not tested with this code, because Docker is not installed on that computer.
