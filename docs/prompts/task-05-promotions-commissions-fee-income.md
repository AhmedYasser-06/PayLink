# PayLink — Phase 2 — Person 3
## Task 05: Promotions, Agent Commissions and Fee Income

### Context

Tasks 01 through 04 have been reviewed and approved based on their implementation reports.

Completed work:

- Repository inspection and baseline validation.
- Payment Lifecycle using the State Design Pattern.
- Fee Calculation using the Strategy Design Pattern.
- Installation of decimal.js.
- 91 automated tests passing.
- Successful lint and build.

We will now complete the remaining independent domain logic for Promotions, Agent Commissions and Fee Income.

### Official Assignment Brief

I am attaching the official PayLink Assignment Brief PDF to this prompt.

Read the complete PDF and use it as the primary source of truth throughout this task and all subsequent Phase 2 tasks.

Cross-check its requirements against the existing repository documentation and the decisions explicitly approved below.

If you discover any conflict, ambiguity or missing requirement, report it and ask me before implementing the affected behavior.

Do not silently resolve conflicting requirements.

### Approved Technical Decisions

- Backend: NestJS and TypeScript.
- Database: PostgreSQL.
- ORM: TypeORM.
- Architecture: Layered Modular Monolith.
- Money calculations: decimal.js.
- Rounding: ROUND_HALF_UP to two decimal places.
- Testing: Jest.
- Git branch: `beshoy-robert`.
- Folder structure: Follow the approved architecture document.

### Newly Approved Business Decisions

1. Promotion end time is inclusive. A promotion remains active at its exact end timestamp.
2. Do not create a commission record when the calculated commission is zero.
3. The applicable commission rate is fixed at payment initiation and must not change during payment processing.
4. Invalid payment amounts, including zero, negative and amounts with more than two decimal places, must be rejected at Payment Request Validation.
5. Persisted fee rules will be associated with individual services rather than only service types, following the ERD.
6. Three separate Red, Green and Refactor commits are approved for the future Payment Idempotency TDD task only.
7. Task 04 may be finalized using one local commit, including its prompt log entry.

Do not implement future-task decisions prematurely.

### Part A — Finalize Task 04

Before starting the new implementation:

1. Inspect the existing Task 04 Git diff.
2. Confirm that only approved Task 04 files and dependencies were changed.
3. Preserve the actual Strategy Pattern before-and-after code and test evidence.
4. Add an accurate Task 04 entry to `docs/prompt-log.md`.
5. Record my approval without fabricating personal critiques or rejected AI suggestions.
6. Run lint, build and all existing tests.
7. Create one local commit containing the approved Task 04 implementation and documentation.

Suggested commit message:

`feat(fees): implement fee calculation using Strategy pattern`

Report the actual commit hash.

Do not push.

### Part B — Promotions

Implement the independent promotion domain logic within the Fees module.

Requirements:

- A promotion applies to its configured biller.
- A promotion has configurable start and end timestamps.
- During an applicable active promotion, the service fee becomes zero.
- The start and end timestamps are both inclusive.
- A promotion must not affect unrelated billers.
- Before the promotion starts or after it ends, normal fee calculation applies.
- The original payment amount remains unchanged.
- The total payable amount must reflect the effective service fee.
- Time-dependent behavior must be deterministic and testable.

Reuse the existing Fee Calculator and Strategy Pattern implementation.

Do not duplicate fee calculation formulas.

If overlapping promotions, disabled promotions, timezone handling or other promotion behavior requires an undocumented decision, ask me before implementing the affected behavior.

Record that the approved inclusive end-time decision differs from the previous ERD proposal. Do not modify the ERD during this task.

### Part C — Agent Commissions

Implement independent commission calculation logic using decimal.js.

Business rules:

- The default commission rate is 40% of the effective service fee.
- The commission rate must be configurable.
- Commission applies only to eligible agent payments that have completed successfully.
- Customer payments do not generate agent commission.
- Use the commission rate captured at payment initiation.
- Subsequent configuration changes must not change the commission for an existing payment.
- Round the calculated commission to two decimal places using ROUND_HALF_UP.
- If the effective service fee is zero, the commission is zero.
- A zero commission must not result in a commission record.

Implement the domain calculation and eligibility rules only.

Do not implement actual wallet credits, payment persistence or commission database records yet.

The actual credit and duplicate protection will be implemented during payment orchestration and integration.

### Part D — Fee Income

Review the official brief, requirements document, architecture document and ERD for the Fee Income business rules.

Implement the independent domain logic for determining fee income on completed payments.

Distinguish clearly between:

- Effective service fee.
- Agent commission.
- Gross fee revenue.
- Net platform fee income.

Before implementing the Fee Income calculation, verify whether the existing approved documentation defines fee income as gross service fees or net revenue after commission.

If the definition is unclear or contradictory, ask me first. Do not invent an accounting rule.

Do not implement actual ledger entries, database records or financial transfers during this task.

### Part E — Required Tests

#### Promotion tests

- Applicable active promotion produces zero service fee.
- Promotion for a different biller does not change the fee.
- Before the start timestamp, normal fee applies.
- At the exact start timestamp, promotion applies.
- During the promotion period, promotion applies.
- At the exact end timestamp, promotion still applies.
- After the end timestamp, normal fee applies.
- The payment amount remains unchanged.
- Total payable amount reflects the effective fee.

#### Commission tests

- A completed agent payment with a 2.50 EGP fee produces a 1.00 EGP commission.
- A completed agent payment with a 3.00 EGP fee produces a 1.20 EGP commission.
- A regular customer payment generates no agent commission.
- An incomplete payment does not qualify for commission.
- A failed, rejected or unknown payment does not qualify for commission.
- A zero service fee produces zero commission.
- Zero commission does not qualify for record creation.
- Commission rounding follows ROUND_HALF_UP.
- Changing the configured commission rate does not change an existing payment's captured rate.

#### Fee income tests

Write tests according to the verified and approved Fee Income definition.

If that definition requires clarification, complete the independent unblocked tests and report the blocked part.

### Part F — Integration Boundaries

Keep the implementation independent of unfinished team modules.

The following remain outside this task:

- Actual wallet commission credits.
- Wallet ledger entries.
- Payment status persistence.
- Biller Catalog integration.
- Database entities and migrations.
- REST endpoints.
- Notifications.
- Payment Orchestration.

Do not create replacement implementations of other team members' modules.

If a dependency is necessary, document the required contract instead of inventing another module.

### Strict Scope and Restrictions

- Work exclusively within Person 3's assigned scope.
- Implement Promotions, Agent Commission calculation and verified Fee Income domain logic only.
- Reuse the existing Fee Calculator.
- Preserve existing approved State and Strategy Pattern behavior.
- Do not install additional dependencies.
- Do not configure TypeORM or PostgreSQL.
- Do not implement database persistence.
- Do not implement payment idempotency yet.
- Do not implement payment orchestration, refunds, callbacks or retries.
- Do not create REST endpoints.
- Do not modify AppModule or shared application configuration.
- Do not modify Wallet, Fraud, Biller Integration, Notifications or other team members' modules.
- Do not modify Docker, Compose or CI/CD.
- Do not modify existing architecture diagrams or the ERD.
- Do not push, pull, merge or rebase.
- Only the approved Task 04 local commit is authorized.
- Do not commit Task 05 before my review.
- Never fabricate test results, AI critiques, rejected suggestions or Git history.
- Never make undocumented business or technical decisions on my behalf.
- Ask me whenever a requirement is unclear.
- Do not expand the scope without my explicit approval.

### Validation

Run:

1. All new Promotion tests.
2. All new Commission tests.
3. Applicable Fee Income tests.
4. Existing Fee Calculator regression tests.
5. Existing Payment Lifecycle tests.
6. The full automated test suite.
7. Lint.
8. Build.
9. Test coverage.
10. Git status and diff inspection.

Report actual execution results only.

### Required Final Report

Provide:

1. Confirmation that the attached official PDF was reviewed.
2. Task 04 finalization and commit hash.
3. Task 05 implementation summary.
4. All created and modified files.
5. Promotion rules and boundary behavior.
6. Commission calculation and eligibility rules.
7. Commission rate snapshot approach.
8. Fee Income definition and implementation status.
9. Automated test results and coverage.
10. Full regression test results.
11. Lint and build results.
12. Integration requirements for future tasks.
13. Documentation conflicts and approved decisions requiring later updates.
14. Remaining blockers and unresolved questions.
15. Git status.
16. Confirmation that no other team member's code was modified.

### Completion Gate

Complete Task 05 only, including the explicitly approved Task 04 finalization.

Do not begin Database Persistence, Payment Idempotency, Payment Orchestration or any subsequent task.

Stop after presenting the report and wait for my explicit review and approval.
