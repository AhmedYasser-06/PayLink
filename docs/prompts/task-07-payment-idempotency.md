# PayLink — Phase 2 — Person 3
## Task 07: Payment Idempotency Using Test-Driven Development

### Context

Tasks 01–05 have been approved. Task 06 implementation has been reviewed and approved for a local commit but remains partially complete because shared database configuration and teammates' real database tables are unavailable.

Current reported baseline:

- 185 passing tests with temporary PostgreSQL 18.6.
- 161 passing tests and 24 skipped tests without PostgreSQL.
- 92.94% overall line coverage with database tests.
- Successful lint and build.
- Payment and Fees entities, repositories and migrations implemented.
- State and Strategy Design Patterns implemented.

We will now implement Payment Idempotency using genuine Test-Driven Development.

This is Person 3's assigned TDD feature and an important requirement of the official assignment.

### Source of Truth

Use the official PayLink Assignment Brief PDF already provided, together with:

- `docs/requirements.md`
- `docs/architecture.md`
- `docs/design/erd.puml`
- `docs/design/domain-class.puml`
- `docs/design/pay_bill_sequence.puml`
- Existing Payment and Fees implementations.
- All previously approved decisions.

If any requirement is unclear or contradictory, ask me before implementing the affected behavior.

Do not silently resolve conflicts or introduce undocumented business rules.

### Approved Technical Decisions

- Backend: NestJS and TypeScript.
- Database: PostgreSQL 17 for the final project.
- ORM: TypeORM.
- Architecture: Layered Modular Monolith.
- Money calculations: decimal.js.
- Monetary rounding: ROUND_HALF_UP to two decimal places.
- Testing: Jest.
- Git branch: `beshoy-robert`.
- Follow the approved architecture folder structure.

### Newly Approved Decisions

1. Finalize Task 06 using one local commit and an accurate prompt log entry.
2. Person 4 owns `audit_records`.
3. Ownership of `system_settings` remains unresolved. Do not implement or assign this module.
4. Defer biller-reference uniqueness until Person 2 confirms the requirement.
5. Refactoring the Fee Calculator to support individual service fee rules is approved.
6. An isolated temporary PostgreSQL 18 server is approved for testing under the restrictions below.
7. Three separate, genuine TDD commits are authorized for Payment Idempotency: Red, Green and Refactor.

No push is authorized.

### Part A — Finalize Task 06

Before starting Task 07:

1. Review Git status and the existing Task 06 changes.
2. Confirm that no unrelated files are included.
3. Run the existing lint, build and available automated tests.
4. Add an accurate Task 06 entry to `docs/prompt-log.md`.
5. Explicitly record that Task 06 remains partially complete.
6. Record that PostgreSQL 18 tests used temporary stand-in tables rather than teammates' real tables.
7. Create one local commit containing only the approved Task 06 implementation and documentation.

Suggested commit message:

`feat(persistence): implement payment and fee repositories and migrations`

Report the actual commit hash.

Do not stage the official assignment PDF.

Stage files explicitly. Never use `git add .` or `git add -A`.

### Part B — Approved Fee Calculator Adjustment

Refactor the existing Fee Calculator so it can calculate fees using an individual service's configured fee rule rather than selecting rules exclusively by service type.

Requirements:

- Preserve the existing Strategy Design Pattern.
- Preserve all approved fee formulas.
- Allow services of the same type to have different configured fee rules.
- Preserve decimal.js and the approved rounding behavior.
- Maintain compatibility with Promotions.
- Do not implement Biller Catalog.
- Do not invent service IDs or seed missing services.
- Add regression tests demonstrating that different services of the same type can have different configured fees.

Run the existing and new Fees tests.

Create a separate local commit for this adjustment so that unrelated changes are not mixed with the Idempotency TDD commits.

Suggested commit message:

`refactor(fees): support individual service fee rules`

### Part C — Inspect Existing Idempotency Requirements

Before writing implementation code, inspect:

- The existing Payment domain model.
- The Payment repository.
- The unique constraint on initiating account and idempotency key.
- The documented payment request fields.
- Existing transaction support.
- Existing payment request validation requirements.
- Relevant requirements in the official assignment brief.

Prepare a short implementation plan identifying:

- Where idempotency handling belongs.
- How identical requests will be recognized.
- How conflicting requests will be rejected.
- How concurrent requests will be handled.
- Which database operations must be atomic.
- Which Wallet integration behaviors remain unavailable.

If request identity, payload comparison, canonicalization, key validation or in-progress response behavior is not defined sufficiently, ask me before implementing that behavior.

Do not invent a new API contract.

### Part D — Required Idempotency Behavior

Implement the approved requirements:

#### 1. Identical repeated requests

When the same initiating account submits the same request with the same idempotency key:

- Only one payment record is created.
- Subsequent requests return the existing payment identity and appropriate existing result or status, according to the documented contract.
- The payment creation workflow is not executed again.
- Financial side effects must not be triggered again by the duplicate request.

#### 2. Same key with different request data

When the same initiating account reuses an idempotency key with different payment request data:

- Reject the conflicting request.
- Preserve the original payment.
- Do not create another payment.
- Do not overwrite the original request data.
- Do not trigger additional financial operations.

Use the existing approved requirements to determine which request fields must match.

Do not compare mutable server-calculated values or timestamps as though they were immutable client request fields.

If the existing schema cannot reliably preserve the original request identity, explain the limitation and ask me before introducing additional database columns.

#### 3. Account-scoped idempotency

The idempotency key is unique per initiating account.

Different initiating accounts may use the same key without being treated as duplicate requests.

Account identity must eventually come from the authenticated account context, not an untrusted client-supplied identity.

Do not implement authentication in this task.

#### 4. Concurrent duplicate requests

If identical requests arrive concurrently:

- At most one request successfully creates the payment.
- Other requests resolve to the existing payment according to the documented behavior.
- The database uniqueness constraint remains the final protection against duplicate records.

Do not rely exclusively on:

- An in-memory map.
- A process-local mutex.
- A check-then-insert sequence without atomic database protection.
- A simple existence check followed by an unprotected insert.

Use an appropriate atomic PostgreSQL operation or safe transaction strategy.

If a unique constraint violation occurs, handle it correctly without continuing to use an aborted PostgreSQL transaction.

Do not interpret unrelated database constraint violations as successful duplicate requests.

### Part E — Genuine TDD: RED

This stage must happen before implementing the new idempotency behavior.

1. Write automated tests covering the approved idempotency behavior.
2. Run the tests against the current implementation.
3. Demonstrate that the new behavioral tests fail because the required functionality is missing.
4. Confirm that unrelated existing tests remain healthy.
5. Preserve actual execution results.

A compilation error, database connection failure or broken test configuration alone is not sufficient evidence of a meaningful RED stage.

If a minimal interface or stub is necessary to make the tests executable, keep it minimal and clearly document it.

Create the first TDD commit:

`test(payments): add failing payment idempotency tests`

Report:

- Commit hash.
- Tests executed.
- Expected behavior.
- Actual failure reasons.

Do not implement the solution before creating this commit.

### Part F — Genuine TDD: GREEN

Implement the minimum production code required to make the RED tests pass.

Requirements:

- Reuse the existing Payment model and repository where appropriate.
- Keep idempotency logic within Person 3's modules.
- Use database-backed duplicate protection.
- Respect the existing account-scoped unique constraint.
- Preserve original payment data.
- Handle concurrent duplicate requests correctly.
- Avoid unnecessary infrastructure and abstractions.
- Keep unfinished Wallet and Biller integrations behind clearly defined boundaries.

Do not implement full Payment Orchestration during this task.

Run:

- The original RED tests.
- Relevant PostgreSQL integration tests.
- All existing automated tests.
- Lint and build.

Create the second TDD commit:

`feat(payments): implement database-backed payment idempotency`

Report the actual commit hash and test results.

### Part G — Genuine TDD: REFACTOR

After the GREEN implementation passes:

1. Review duplication and unnecessary complexity.
2. Improve naming, readability and separation of responsibilities.
3. Refactor only where an actual improvement is justified.
4. Preserve observable behavior.
5. Do not weaken tests or database constraints.
6. Run the same behavioral tests again.
7. Run the full regression suite, lint and build.

Create the third TDD commit:

`refactor(payments): simplify payment idempotency implementation`

The Refactor commit must contain a meaningful improvement, not an artificial change created solely to satisfy the assignment.

If no genuine improvement is necessary, explain that and ask me how to proceed.

Preserve the actual Red, Green and Refactor commit history.

Do not squash, amend, rebase, backdate or fabricate commits.

### Part H — Required Tests

At minimum, cover:

| Test case | Expected behavior |
|---|---|
| First request with a new key | One payment created |
| Identical request repeated | Existing payment returned |
| Same key with different request data | Request rejected |
| Same key used by different accounts | Independent payments |
| Different keys used by the same account | Independent payments |
| Concurrent identical requests | One persisted payment |
| Concurrent conflicting requests | One accepted request; conflicting request rejected |
| Duplicate after payment status changes | Existing payment returned according to the documented contract |
| Duplicate request after repository or service recreation | Existing persisted payment returned |
| Unrelated database constraint failure | Not incorrectly treated as an idempotency match |

Also verify:

- The original payment amount and other immutable data remain unchanged.
- Duplicate requests do not create unnecessary status history records.
- The database unique constraint is enforced.
- Concurrent tests use independent database connections or transactions.
- Concurrency tests genuinely exercise overlapping requests rather than sequential requests.
- Database-backed idempotency survives application-level object recreation.

Where financial operations are represented by test doubles, verify that the duplicate request does not invoke the simulated financial workflow again.

Clearly label these as mock or fake interaction tests.

They do not prove that real Wallet operations are atomic or that a customer cannot be charged twice in the integrated system.

### Part I — Isolated PostgreSQL Testing

You have permission to reuse the isolated temporary PostgreSQL 18 testing approach from Task 06.

Restrictions:

- Use a new, dedicated temporary data directory.
- Use port `55432` only after confirming it is available.
- Bind the temporary server to the local machine only.
- Do not connect to or modify the existing PostgreSQL server on port `5432`.
- Do not access personal or shared databases.
- Use a dedicated disposable test database.
- Temporary stand-in tables for teammates' dependencies are permitted only inside the test environment.
- Do not add stand-in tables to production migrations or production modules.
- Run the approved migrations and integration tests only in this isolated environment.
- Stop the temporary server after testing.
- Delete only the temporary directory created specifically for this task.
- Do not expose database credentials.

Record the PostgreSQL version, test environment and actual execution results.

Final compatibility with PostgreSQL 17 and teammates' real database schemas remains unverified until the integrated environment is available.

### Part J — TDD and Assignment Evidence

Prepare accurate documentation for the Payment Idempotency TDD feature.

Include:

- The original requirement.
- The problem solved.
- The initial failing tests.
- Actual RED execution results.
- The RED commit hash.
- The minimum GREEN implementation.
- Actual GREEN execution results.
- The GREEN commit hash.
- The REFACTOR changes.
- Actual REFACTOR execution results.
- The REFACTOR commit hash.
- Final regression results.
- Database concurrency protection.
- Remaining integration limitations.
- Relevant file paths.

Preserve real prompts, AI responses and corrections for the assignment prompt log.

Do not fabricate human critiques, rejected AI suggestions or approvals.

Leave my personal critique and final Task 07 verdict for my review.

### Strict Scope and Restrictions

- Work exclusively within Person 3's assigned scope.
- Implement Payment Idempotency only, apart from the explicitly approved Task 06 finalization and Fee Calculator adjustment.
- Do not implement full Payment Orchestration.
- Do not implement Wallet holds, captures, releases or credits.
- Do not implement Biller Integration.
- Do not implement payment callbacks, status query retries or refunds.
- Do not implement Notifications or Audit.
- Do not create or assign the `system_settings` module.
- Do not add biller-reference uniqueness.
- Do not modify other team members' modules.
- Do not create replacement production tables for missing teammates' tables.
- Do not modify shared database configuration, Docker, Compose or CI/CD.
- Do not modify AppModule or introduce REST endpoints.
- Do not install additional dependencies without approval.
- Do not change existing business rules or architecture decisions.
- Do not modify database schemas beyond previously approved changes without asking me.
- Do not modify the ERD or architecture documents yet.
- Do not execute migrations against existing or shared databases.
- Do not stage or commit the assignment PDF.
- Do not fetch, pull, push, merge or rebase without approval.
- Only the explicitly authorized local commits are permitted.
- Never fabricate test results, implementation evidence or Git history.
- Ask me before resolving any unclear requirement.
- Do not expand the scope without my explicit approval.

### Required Final Report

Provide:

1. Task 06 finalization and commit hash.
2. Fee Calculator adjustment and commit hash.
3. Idempotency implementation summary.
4. All created and modified files.
5. Request comparison approach.
6. Account-scoped idempotency behavior.
7. Database concurrency protection.
8. RED test results and commit hash.
9. GREEN test results and commit hash.
10. REFACTOR changes, test results and commit hash.
11. Sequential duplicate request test results.
12. Concurrent duplicate and conflicting request test results.
13. PostgreSQL integration test results.
14. Full automated test suite results.
15. Lint, build and coverage results.
16. TDD documentation and evidence.
17. Remaining database and Wallet integration limitations.
18. Outstanding decisions and questions.
19. Git status and ordered list of local commits created.
20. Confirmation that no other team member's code was modified.

Clearly distinguish between:

- Verified production behavior.
- Behavior verified using real PostgreSQL with temporary stand-in tables.
- Behavior tested only through mocks or fakes.
- Behavior that remains unimplemented or unverified.

Do not claim exactly-once charging, atomic Payment and Wallet updates, or successful end-to-end payment integration until those behaviors have been tested with the actual integrated modules.

### Completion Gate

Complete Task 07 only.

Do not begin Task 08 Payment Orchestration or any subsequent task.

If any requirement, dependency or implementation decision is unclear, stop the affected work and ask me.

After completing the authorized work, present the final report and wait for my explicit review and approval.
