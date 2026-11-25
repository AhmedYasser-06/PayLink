# PayLink — Phase 1 Requirements Specification

## 1. Problem Summary
PayLink is a backend system in Egypt for paying utility bills (electricity, water, mobile top-up, and internet) from a digital wallet in EGP, either directly by customers or through agents. The main goal is to handle money accurately using a ledger and holds, prevent double charges or wrong states when billers are slow, fail, or time out, calculate fees and agent commissions cleanly, support refunds and daily reconciliation/totals, and make it easy to add new billers without breaking the rest of the system.

## 2. Stakeholders
* **Customer:** Registers with a basic wallet, tops up balance, checks bills, pays utility bills, tracks transactions and notifications, and requests refunds.
* **Agent:** Operates a terminal to pay bills on behalf of customers, helps with cash top-ups, and earns commission on completed payments.
* **Support Agent:** Searches payments and full history by reference, blocks or unblocks accounts, reviews refund requests, and checks reconciliation differences.
* **Admin:** Manages billers and services, updates configurable fees/limits without redeployment, and views daily totals (payments, fees earned, commissions paid, failures per biller).
* **Mock Billers (ElectroCo, AquaCo, TopUpNet, and NetCo batch):** External/simulated utility providers with different protocols and behaviors (fast REST JSON, slower SOAP-style XML, async callback REST JSON, and daily batch CSV).
* **Engineering & QA Team (Backend, DevOps, Reviewers, TAs):** Builds, tests, reviews PRs, runs CI/CD, and verifies Phase 1 and Phase 2 deliverables.

## 3. User Stories (Given / When / Then)

### US-01: Customer Registration with Basic Verification (Must)
* **Given** a new customer wants to use PayLink,
* **When** the customer registers an account,
* **Then** the system creates the customer profile and wallet with a basic verification level.

### US-02: Upgrade Customer to Verified (Should)
* **Given** a customer has a basic account,
* **When** the customer is upgraded to a verified account,
* **Then** the system raises their daily payment limit from 5,000 EGP to 30,000 EGP.

### US-03: View Wallet Balance and Transaction History (Must)
* **Given** a customer has a wallet with ledger entries,
* **When** the customer views their wallet,
* **Then** the system shows the available balance, held balance, and transaction history.

### US-04: Top Up Wallet (Must)
* **Given** a customer wallet exists,
* **When** the customer tops up via simulated card or agent cash,
* **Then** the system records a ledger entry and increases the available balance using exact decimal arithmetic.

### US-05: Ledger-Driven Balance Integrity (Must)
* **Given** money moves in a wallet (top-up, hold, capture, release, commission, refund),
* **When** a balance is checked or updated,
* **Then** every balance change creates a ledger entry and balances are computed from the ledger rather than overwritten directly.

### US-06: Admin Manage Billers and Services (Must)
* **Given** an admin is managing the biller catalog,
* **When** the admin adds, edits, or disables a biller or service,
* **Then** the system updates the catalog configuration and active status accordingly.

### US-07: View Billers and Required Input Fields (Must)
* **Given** active billers and services exist in the catalog,
* **When** a customer views available billers,
* **Then** the system shows the billers, required input fields (such as meter number or phone number), and min/max limits (5 EGP to 10,000 EGP).

### US-08: Run Bill Inquiry Before Paying (Must)
* **Given** a customer selects a biller, service, and required input field,
* **When** the customer runs a bill inquiry,
* **Then** the system fetches the bill amount from the biller and shows the bill amount, service fee, and total before payment.

### US-09: Pay a Bill from Wallet (Must)
* **Given** a customer has checked a bill and has sufficient funds within limits,
* **When** the customer confirms paying the bill from their wallet,
* **Then** the system starts the payment flow with a unique reference and processes it through the payment lifecycle.

### US-10: Idempotent Payment Requests (Must)
* **Given** a client sends a payment request with an idempotency key,
* **When** the same request is sent again (such as during a slow network retry),
* **Then** the system does not charge twice and returns the original payment result (keys are unique per initiating account; the same key with different payment data is rejected without a new charge).

### US-11: Strict Payment Life Cycle Transitions (Must)
* **Given** a payment is in a specific state (`Initiated`, `FundsHeld`, `Rejected`, `SentToBiller`, `Completed`, `Failed`, `Unknown`, `Refunded`),
* **When** an event occurs,
* **Then** the system allows only valid transitions from the payment life cycle and rejects invalid ones (keeping `Completed`, `Rejected`, and `Refunded` final).

### US-12: Hold Funds Before Biller Call and Release on Failure (Must)
* **Given** fraud checks pass and the wallet has enough funds for a payment,
* **When** funds are held (`FundsHeld`) and the biller refuses (`Failed`),
* **Then** the payment transitions to Failed, and the held amount is released back to the available balance of the original funding wallet (the customer's, or the agent's for agent payments), transitioning the payment to Refunded.

### US-13: Timeout Moves to Unknown and Retries (Must)
* **Given** a payment is sent to a live biller (`SentToBiller`),
* **When** the biller does not answer within the 10-second timeout,
* **Then** the payment moves to `Unknown` (keeping funds held, not auto-refunded), the customer is told the payment is being processed, and it is re-queried up to 3 times (at 1, 5, and 15 minutes after entering `Unknown`) before waiting for reconciliation.

### US-14: Asynchronous Callbacks and Duplicate Protection (Must)
* **Given** a payment is sent to TopUpNet asynchronously,
* **When** TopUpNet sends a callback ("success" or "failed") or sends the same "success" callback twice,
* **Then** the system updates the payment once on the first valid callback and safely ignores and logs duplicate callbacks; while TopUpNet has only answered "accepted" the payment stays `SentToBiller`, and if no final callback arrives within 15 minutes of "accepted" it moves to `Unknown`.

### US-15: Support Multiple Billers with Different Formats (Must)
* **Given** billers use different protocols and formats,
* **When** payments or inquiries run against ElectroCo (REST/JSON), AquaCo (SOAP-style XML), and TopUpNet (async REST/JSON),
* **Then** the system adapts each biller cleanly (with NetCo daily batch CSV supported as optional/extra).

### US-16: Fee Calculation Rules Including Promotions (Must)
* **Given** a payment is calculated for a biller,
* **When** fees are computed,
* **Then** the system applies fixed 2.50 EGP for electricity/water, 1.5% (min 1 EGP) for mobile top-up, tiered (2 EGP up to 200 EGP; 4 EGP above 200 EGP) for internet, or 0 EGP during an active promotion window for the chosen biller.

### US-17: Agent Pays on Behalf and Earns Commission (Should)
* **Given** an agent submits a bill payment on behalf of a customer, paid from the agent's own wallet with the customer as beneficiary,
* **When** the payment completes,
* **Then** the system completes the payment and credits 40% of the service fee as commission to the agent's wallet.

### US-18: Enforce Single and Daily Payment Limits (Must)
* **Given** a customer or agent initiates a payment,
* **When** the bill amount is outside the 5 EGP to 10,000 EGP single-payment range, or the day's payments including fees would exceed the daily limit (5,000 EGP basic / 30,000 EGP verified),
* **Then** the system rejects the payment with a clear reason.

### US-19: Velocity Rule Temporary Block (Should)
* **Given** an account makes payment attempts,
* **When** more than 5 payments occur within 60 seconds from one account,
* **Then** the system blocks the account for 10 minutes.

### US-20: Support Search Payment and Full History by Reference (Must)
* **Given** a support employee looks up a transaction using its payment reference,
* **When** the search is submitted,
* **Then** the system returns the payment record along with its state/event history.

### US-21: Support Block and Unblock Account (Should)
* **Given** a support employee manages a customer or agent account,
* **When** the support employee blocks or unblocks the account,
* **Then** the system updates the account block status and records the action.

### US-22: SMS and Push Notifications on Completion and Failure (Must)
* **Given** a payment reaches a completed or failed outcome,
* **When** the outcome is recorded,
* **Then** the system sends an SMS and a push notification to the customer, and a failure message states a clear reason.

### US-23: Notification Retries and Undelivered Status (Should)
* **Given** sending an SMS or email fails (for example, provider is down),
* **When** delivery errors occur,
* **Then** the system retries up to 3 times and marks the notification as undelivered if it still fails without breaking the completed payment.

### US-24: Admin Update Fees and Limits Without Redeploying (Should)
* **Given** an admin wants to change configurable fee or limit values,
* **When** the values are updated in configuration/runtime settings,
* **Then** the new values take effect without redeploying the application.

### US-25: Audit Log for Money Movements and Admin Actions (Must)
* **Given** any money movement or admin action occurs,
* **When** the operation runs,
* **Then** the system writes an audit log entry capturing who performed it, when it happened, and why/what changed.

### US-26: Daily Reconciliation Report from Settlement File (Should)
* **Given** a biller provides a daily settlement file,
* **When** reconciliation runs against PayLink's payment records,
* **Then** the system generates a reconciliation report and flags any differences (such as a payment marked Failed in PayLink but listed in the settlement file) for support review, without changing any final payment state automatically.

### US-27: Request Refund of a Completed Payment (Could, deferred; see Decision 1)
* **Given** a customer requests a refund for a completed payment,
* **When** a support agent reviews and approves the refund,
* **Then** the system processes the refund cleanly with proper ledger and audit entries.

### US-28: View Daily Totals for Admin (Could)
* **Given** an admin requests daily summary metrics,
* **When** the daily totals view is queried,
* **Then** the system returns total payments, fees earned, commissions paid, and failures per biller.

## 4. Non-Functional Requirements (NFRs)
1. **Correctness:** Zero double charges and zero negative balances in concurrency and duplicate request tests, using exact decimal types (never floating point).
2. **Performance:** Sustained throughput of 100 payments per second for 1 minute against the mock billers.
3. **Resilience:** A biller outage or slow response does not stop payments to other working billers; `Unknown` payments are never auto-refunded before verification.
4. **Modifiability:** Adding a new biller requires changes only in the Biller Integration module and configuration without altering existing core modules.
5. **Auditability:** 100% of money movements have an audit record showing who, when, and why, alongside append-only ledger history.
6. **Testability:** At least 70% line coverage on domain logic measured in CI, plus automated tests for all 8 hard cases and integration/unit suites.

## 5. Key Decisions and Resolved Ambiguities
1. **Refunds of Completed vs Failed Payments:** The payment lifecycle defines `Failed -> Refunded` when a hold is released, while FR-27 asks for refunding a completed payment with support approval. We decided `Completed` stays final, as section 2.5 of the brief requires. US-27 is a Could and is deferred; if it is built later, it is a separate support-approved refund record with its own ledger credit and audit record, the payment stays `Completed`, and no new payment state is added.
2. **NetCo Batch File Timing & Format:** FR-15 notes that ElectroCo, AquaCo, and TopUpNet are required and NetCo daily batch CSV is optional/extra, so we decided to prioritize the 3 live/callback billers first and confirm exact CSV column formats if NetCo is included.
3. **Promotion Window Precedence:** When a promotion sets a biller's fee to 0 EGP during a configured date range, we decided promotion rules override standard biller fee rules while still recording the calculation cleanly.
4. **Reconciliation Differences Handling:** When the nightly settlement file disagrees with PayLink status (e.g., `Failed` vs present in settlement file), we decided to flag it in the reconciliation report for support/admin review rather than mutating states blindly.
5. **Who Upgrades a Customer (US-02):** The brief names no actor, so we decided the Admin performs the upgrade to verified.
6. **Daily Limit Basis:** The daily limit counts each payment's total (bill amount + service fee); the 5 to 10,000 EGP single-payment range applies to the bill amount.
7. **Funding Wallet:** A customer's own payment is paid from the customer's wallet; an agent-assisted payment is paid from the agent's wallet. A failed payment is always released to the wallet that funded it.
8. **TopUpNet Timeout:** The 10-second timeout applies to the first live answer. TopUpNet's "accepted" keeps the payment in `SentToBiller`; with no final callback within 15 minutes of "accepted", the payment becomes `Unknown`.
9. **Unknown Payments:** The customer is told the payment is being processed. `Unknown` is resolved only by a verified outcome (re-query, valid callback, or authoritative reconciliation evidence) and is never refunded automatically.
