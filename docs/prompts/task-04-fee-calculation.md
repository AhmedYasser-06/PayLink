# PayLink — Phase 2 — Person 3
## Task 04: Fee Calculation and Strategy Design Pattern

### Context

Tasks 01, 02 and 03 have been reviewed and approved based on their implementation reports.

The Payment Lifecycle has been implemented using the State Design Pattern. All 61 lifecycle tests passed before and after refactoring, and all 74 project tests passed.

We will now implement the independent Fee Calculation domain using the Strategy Design Pattern.

Our scope remains strictly limited to Person 3: Payment Processing, Fees and Commissions, and assigned Architecture deliverables.

### Approved Decisions

- Backend: NestJS and TypeScript.
- Database: PostgreSQL with TypeORM.
- Architecture: Layered Modular Monolith.
- Testing: Jest.
- Branch: `beshoy-robert`.
- Follow the folder structure defined in the architecture document.
- Money calculations: decimal.js.
- Rounding: ROUND_HALF_UP to two decimal places.
- Installation of decimal.js is explicitly approved.
- Pattern documentation directory: `docs/patterns/`.
- Updating the prompt log is approved.
- Task 03 must use one commit containing its final implementation, with the actual before-refactoring code preserved in its evidence document.

### Part A — Finalize Task 03

Before implementing Task 04:

1. Review the existing six Task 03 files and their Git diff.
2. Confirm that no unrelated files have been modified.
3. Preserve the actual before-and-after implementations and test evidence.
4. Add an accurate Task 03 entry to `docs/prompt-log.md`.
5. Do not fabricate my personal critique or claim that I rejected an AI suggestion unless I actually did.
6. Run the existing validation commands.
7. Create one local commit containing only the approved Task 03 implementation and associated documentation.
8. Report the commit hash.

Suggested commit message:

`feat(payments): implement payment lifecycle using State pattern`

Do not push.

### Part B — Source of Truth

Review:

- The official PayLink Assignment Brief.
- `docs/requirements.md`
- `docs/architecture.md`
- `docs/design/erd.puml`
- `docs/design/domain-class.puml`
- `docs/design/pay_bill_sequence.puml`

If the official brief is still unavailable, request it before beginning Task 04 implementation.

If there are conflicting requirements, unclear business rules, or missing decisions relevant to this task, ask me before implementing the affected behavior.

Do not silently resolve conflicts.

### Part C — Install decimal.js

Install decimal.js using npm in the backend directory.

This is the only new dependency approved for this task.

Verify that:

- decimal.js is recorded in package.json and package-lock.json.
- No unrelated dependencies are upgraded intentionally.
- The existing application still builds.
- All existing tests continue to pass.

Do not install TypeORM, pg or other dependencies yet.

### Part D — Implement Fee Calculation

Implement the following approved business rules:

| Service | Fee calculation |
|---|---|
| Electricity | Fixed 2.50 EGP |
| Water | Fixed 2.50 EGP |
| Mobile top-up | 1.5% of the bill amount, minimum 1 EGP |
| Internet | 2 EGP when the amount is at most 200 EGP; 4 EGP above 200 EGP |

The total payable amount is:

`bill amount + service fee`

All monetary calculations must use decimal.js rather than JavaScript floating-point arithmetic.

Round calculated monetary results to two decimal places using ROUND_HALF_UP.

Do not introduce additional fees, maximum fee caps, discounts or service types.

Keep business rule values configurable rather than hardcoding them inside strategy implementations. If configuration ownership or representation requires an unresolved team decision, ask me before implementing it.

### Part E — Strategy Design Pattern

Create the appropriate domain files under:

`backend/src/modules/fees/domain/`

Follow existing naming conventions and the approved architecture.

Implementation steps:

1. Create a minimal working fee calculator using conditional logic as the initial implementation.
2. Write behavioral tests for the approved fee rules.
3. Run the tests against the initial implementation.
4. Preserve the actual initial code and execution results.
5. Refactor the calculator using the Strategy Design Pattern.
6. Define a common fee calculation strategy interface.
7. Implement fixed-fee, percentage-fee and tiered-fee strategies.
8. Implement a simple mechanism for selecting the appropriate strategy based on the service type.
9. Reuse the fixed-fee strategy for electricity and water where appropriate.
10. Run the exact same behavioral tests after refactoring.
11. Verify Pass-to-Pass behavior.

Avoid unnecessary abstractions, duplicated logic and overengineering.

Do not fabricate historical code. Clearly explain that the initial implementation was created during this task for the purpose of demonstrating the refactoring.

### Part F — Required Tests

At minimum, cover these cases:

| Service | Amount | Expected fee | Expected total |
|---|---:|---:|---:|
| Electricity | 100.00 | 2.50 | 102.50 |
| Water | 150.00 | 2.50 | 152.50 |
| Mobile | 50.00 | 1.00 | 51.00 |
| Mobile | 67.00 | 1.01 | 68.01 |
| Mobile | 100.00 | 1.50 | 101.50 |
| Mobile | 200.00 | 3.00 | 203.00 |
| Internet | 199.99 | 2.00 | 201.99 |
| Internet | 200.00 | 2.00 | 202.00 |
| Internet | 200.01 | 4.00 | 204.01 |
| Internet | 300.00 | 4.00 | 304.00 |

Also test:

- Decimal precision.
- ROUND_HALF_UP behavior.
- Percentage fee minimum.
- Tiered fee boundary conditions.
- Correct strategy selection.
- Exact calculation of the total payable amount.

If handling invalid amounts, unsupported service types or monetary inputs with more than two decimal places requires an undocumented business decision, ask me before implementing that behavior.

Do not assume that payment amount limits belong inside the fee calculator.

### Part G — Design Pattern Evidence

Create an appropriate Strategy Pattern evidence document in `docs/patterns/`.

Include:

- The original problem.
- The actual code before refactoring.
- The actual AI refactoring prompt and generated proposal.
- The final implementation.
- Test results before and after refactoring.
- Benefits and trade-offs.
- Potential unnecessary complexity, risks or weaknesses for my review.
- The relevant repository file locations.

Leave my personal critique for my review. Do not invent rejected AI suggestions or claim human approval that has not occurred.

### Strict Scope and Restrictions

- Implement Fee Calculation only.
- Do not implement Promotions yet.
- Do not implement Agent Commissions or Fee Income yet.
- Do not implement Payment Orchestration.
- Do not modify the approved Payment Lifecycle behavior.
- Do not implement payment idempotency.
- Do not implement refunds, callbacks or retries.
- Do not create REST endpoints.
- Do not configure TypeORM, PostgreSQL or database migrations.
- Do not modify AppModule or shared application configuration.
- Do not modify other team members' modules.
- Do not modify Wallet or Fraud code.
- Do not modify Biller Integration or Notifications.
- Do not modify Docker, Compose or CI/CD.
- Do not update unrelated dependencies.
- Do not modify existing architecture decisions or diagrams.
- Do not push, pull, merge or rebase.
- Only the approved Task 03 local commit is authorized.
- Do not commit Task 04 before my review.
- Never invent requirements or make undocumented decisions.
- Ask me first whenever a requirement or decision is unclear.
- Do not expand the scope without my explicit approval.

### Validation

Run:

1. Fee Calculator tests before refactoring.
2. The same Fee Calculator tests after refactoring.
3. All existing automated tests.
4. Lint.
5. Build.
6. Test coverage.
7. Git status and diff inspection.

Clearly distinguish actual execution results from expected results.

### Required Final Report

Provide:

1. Task 03 finalization and commit hash.
2. Dependency installation results.
3. Task 04 implementation summary.
4. All created and modified files.
5. Fee calculation rules and configuration approach.
6. Strategy Pattern explanation.
7. Actual before-and-after code.
8. Test results before and after refactoring.
9. Full regression test results.
10. Lint, build and coverage results.
11. Design Pattern evidence.
12. Proposed critique for my review.
13. Remaining issues and unresolved decisions.
14. Git status.
15. Confirmation that no other team member's modules were modified.

### Completion Gate

Complete Task 04 only, including the explicitly approved Task 03 finalization.

Do not begin Promotions, Agent Commissions, Persistence or any subsequent implementation task.

Stop after presenting the report and wait for my explicit review and approval.
