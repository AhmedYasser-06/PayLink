# Person 1 Documentation — Accounts, Wallet & Fraud Checks

## Update (2026-12-17): database version

Beshoy Robert added this version with Claude Code. Madonna Gergis agreed to the change. Her code review is still open. Where the text below differs, this section is correct.

- Accounts, sessions, wallets, holds and the ledger are stored in PostgreSQL. `AccountStatusService` was replaced by `AccountsService`.
- A passcode of at least 8 characters is required. Only its scrypt hash is stored.
- Login is by email only and gives a token for 8 hours. A blocked account stops immediately.
- Customers register themselves. An admin creates agents and support accounts. The first admin comes from environment variables.
- The fraud chain keeps its four checks. It now receives its facts from the database and its limits from the settings.
- Agents have the 30,000 EGP daily limit, and the day starts at midnight in Egypt.
- `wallet-ledger.ts` and `wallet-concurrency.ts` are the earlier in-memory version. They remain for Person 4's audit test and as TDD evidence.

## Overview
This document summarizes the **Requirements Updates / Clarifications** and **Implemented Business Rules** for **Person 1 (Accounts, Wallet & Fraud Checks)** in the PayLink backend (`src/accounts-wallet/`), developed independently on branch `person1-phase2` without modifying Phase 1 artifacts.

---

## Requirements Updates & Clarifications
* **Exact Decimal / Cent Arithmetic:** Monetary values are handled with exact decimal / cent-based logic (`cents` / exact decimal strings) to avoid floating-point rounding discrepancies.
* **Ledger-Derived Balances:** Wallet balances (`available` and `held`) are derived from immutable ledger entries (`top-up`, `hold`, `capture`, `release`, `refund`, `commission`) rather than mutated as standalone numbers.
* **Hold, Capture & Release Semantics:**
  * `hold`: Moves funds from `available` to `held` (fails if `available` is insufficient).
  * `capture`: Finalizes held funds by reducing `held` (fails if `amount` exceeds `held`).
  * `release`: Returns held funds back to `available` (fails if `amount` exceeds `held`).
* **Source-Wallet Return Rule (Agent / Payer Flows):** Any `release` or reversal of a failed/cancelled operation returns funds to the exact **source wallet (`walletId`)** from which the funds were originally reserved/debited (e.g., an `agent` wallet when the agent paid from their own wallet), rather than defaulting to a `customer` wallet; payment check evaluation also preserves and exposes `sourceWalletId` from the evaluated `payerWallet`.
* **Daily Limit Scope:** Daily spend limits apply to the combined transaction total (`billAmount + serviceFee`) per account per day.
* **Concurrent Wallet Reservations:** Simultaneous operations targeting the same wallet are serialized via a per-wallet queue (`WalletConcurrencyGuard`) to prevent race conditions and over-reservation.

---

## Implemented Business Rules
* **Customer Onboarding, Authentication & Wallet Defaults:**
  * New customers start with verification level `basic`, `isBlocked = false`, and a wallet in `EGP` with `0.00` available and `0.00` held balance.
  * Accounts support credential setup (`setCredentials`) and identifier-based sign-in (`login` by account ID or email via `findAccountByIdentifier`), returning an `AuthSession` and rejecting invalid credentials or currently blocked accounts.
* **Wallet Top-Ups (`simulated-card` & `agent-cash`):**
  * Supports `topUpWallet` using either `simulated-card` (requiring a 4-digit `cardLast4` or `cardReference`) or `agent-cash` (requiring a valid `agentId`), recording a `top-up` ledger entry and returning the updated ledger-derived balance.
* **Verification & Account Status Management (`AccountStatusService`):**
  * Customers can be upgraded from `basic` to `verified` by an `admin`.
  * Supports permanent blocks and temporary cooldown blocks (e.g., 10 minutes) as well as unblocking once temporary blocks expire, recording audit entries (`auditEvents`).
* **Fraud Check Pipeline (`PaymentFraudPipeline` — Chain of Responsibility):**
  1. **Blocked Account Check:** Rejects payments if the payer account is currently blocked (permanent or active temporary block).
  2. **Single Transaction Limit Check:** Requires `billAmount` to be between `5.00` EGP and `10,000.00` EGP (accepting `10,000.00` EGP and rejecting amounts above `10,000.00` EGP).
  3. **Daily Spend Limit Check:** Enforces a daily cap (`billAmount + serviceFee`) of `5,000.00` EGP for `basic` accounts and `30,000.00` EGP for `verified` accounts.
  4. **Velocity Check:** Tracks attempts within a 60-second rolling window; more than 5 attempts (`> 5` in 60s) triggers an automatic 10-minute temporary block and rejects the attempt.
* **Concurrency Control (`WalletConcurrencyGuard`):**
  * Serializes exclusive operations per `walletId` (such as `reserveWithHold`) so concurrent holds on the same wallet cannot over-commit available balance, developed following TDD (`test -> feat -> chore` commit sequence).

---

## Implemented Files & Unit Tests (`src/accounts-wallet/`)
* `accounts-wallet.types.ts` — Core types, roles, verification levels, auth session, top-up types, payment check result (`sourceWalletId`), and ledger entry definitions.
* `wallet-ledger.ts` & `wallet-ledger.spec.ts` — Customer registration, identifier lookup, ledger-based balance calculation, `topUpWallet` (`simulated-card` / `agent-cash`), `hold`, `capture`, `release`, and negative/over-held rejections.
* `account-status.ts` & `account-status.spec.ts` — Credentials/login, verification upgrade (`basic` -> `verified`), permanent/temporary blocks, unblocking, and audit trail.
* `payment-checks.ts` & `payment-checks.spec.ts` — Chain of Responsibility fraud pipeline (single limit including `10,000.00` EGP boundary, already-blocked account rejection, daily limit by verification tier, 60s/10m velocity block, and explicit `sourceWalletId` in evaluation results).
* `wallet-concurrency.ts` & `wallet-concurrency.spec.ts` — Per-wallet exclusive queue and TDD test for concurrent wallet reservations.