# PayLink — Phase 2 — Person 3
## Task 06: Database Persistence and Data Integrity

### Context

Tasks 01 through 05 have been reviewed and approved based on their implementation reports.

Completed work:

- Repository inspection and baseline testing.
- Payment Lifecycle using the State Design Pattern.
- Fee Calculation using the Strategy Design Pattern.
- Promotions.
- Agent Commission calculation.
- Gross and Net Fee Income calculation.
- decimal.js integration.
- 126 automated tests passing.
- Successful lint and build.

The existing domain logic is independent of database persistence. This task introduces persistence for Person 3's assigned modules only.

### Source of Truth

Use the official PayLink Assignment Brief PDF already provided, together with:

- `docs/requirements.md`
- `docs/architecture.md`
- `docs/design/erd.puml`
- `docs/design/domain-class.puml`
- `docs/design/payment_state_diagram.puml`
- `docs/design/pay_bill_sequence.puml`
- `docs/design/failed_payment_refund_sequence.puml`

Also consider all decisions explicitly approved during Tasks 01–05.

If any source is unavailable, or if requirements conflict, report the issue and ask me before implementing the affected behavior.

Do not silently resolve conflicts or invent requirements.

### Approved Technical Decisions

- Backend: NestJS and TypeScript.
- Database: PostgreSQL 17 through Docker Desktop.
- ORM: TypeORM.
- Money calculations: decimal.js.
- Rounding: ROUND_HALF_UP to two decimal places.
- Architecture: Layered Modular Monolith.
- Testing: Jest.
- Git branch: `beshoy-robert`.
- Follow the folder structure defined in the architecture document.
- Installation of `typeorm`, `pg` and `@nestjs/typeorm` is approved, subject to compatibility verification.

### Newly Approved Decisions

1. Finalize Task 05 using one local commit and an accurate prompt log entry.
2. Add a `commission_rate` column to the payments table to preserve the applicable commission rate at payment initiation.
3. If a promotion expires between bill inquiry and payment initiation, recalculate the total and require customer confirmation if it changes.
4. Use Docker Desktop for the PostgreSQL environment.
5. Person 4 owns shared database connection configuration, Docker Compose and CI/CD configuration.
6. Fee rules must be associated with individual services.
7. Promotion start and end timestamps are inclusive.
8. Zero commissions must not generate commission records.
9. The `fee_income` table stores gross service fee revenue. Net platform income is calculated after subtracting commission.

Do not implement payment quotation confirmation or orchestration in this task. Preserve these approved decisions for the appropriate future tasks.

### Part A — Finalize Task 05

Before introducing persistence:

1. Inspect the Task 05 files and Git status.
2. Confirm that only approved Task 05 files are included.
3. Run the full test suite, lint and build.
4. Add an accurate Task 05 entry to `docs/prompt-log.md`.
5. Do not fabricate human critiques or rejected AI suggestions.
6. Create one local commit containing only the approved Task 05 implementation and documentation.

Suggested commit message:

`feat(fees): implement promotions commissions and fee income`

Report the actual commit hash.

Do not include the untracked official assignment PDF.

Stage files explicitly. Do not use `git add .` or `git add -A`.

Do not push.

### Part B — Database Readiness and Dependency Inspection

Before implementing database persistence, inspect:

1. Whether Docker Desktop is installed and running.
2. Docker and Docker Compose versions.
3. The existing PostgreSQL 17 Compose configuration.
4. Existing database connection configuration.
5. Whether Person 4 has completed the shared TypeORM configuration.
6. Existing database entities and migrations from other team members.
7. The PostgreSQL schema and foreign key dependencies required by Person 3's tables, where inspection is authorized.
8. Compatibility between the existing NestJS version and the approved database dependencies.

Do not assume that Docker is ready simply because I selected Docker Desktop.

Do not connect to the existing local PostgreSQL process or use an existing database without my explicit permission.

Do not install Docker Desktop automatically.

Do not start, stop or modify shared containers without approval.

If the database environment is unavailable, report the blocker and continue only with independent, safe persistence work that does not require a live database.

### Part C — Install Approved Dependencies

After reviewing compatibility, install only:

- `typeorm`
- `pg`
- `@nestjs/typeorm`

Do not use forced installation or bypass peer dependency conflicts.

If compatible versions cannot be installed normally, stop and ask me.

Verify:

- Changes to `package.json` and `package-lock.json`.
- No unrelated dependency upgrades.
- Successful lint and build.
- Existing automated tests still pass.

Coordinate with Person 4 to avoid duplicate or incompatible dependency changes.

### Part D — Define Data Ownership and Foreign Key Dependencies

Our persistence scope contains exactly these six tables:

1. `payments`
2. `payment_status_history`
3. `fee_rules`
4. `promotions`
5. `commissions`
6. `fee_income`

Before creating entities or migrations, prepare a dependency inventory containing:

- Table name.
- Primary key.
- Required columns and data types.
- Unique constraints.
- Foreign keys.
- Referenced table and column.
- Owning team member.
- Whether the referenced table already exists.
- Any missing or conflicting schema decisions.

Follow the approved ERD and repository conventions.

Do not invent foreign key targets, identifier types, referenced tables or deletion policies.

If a referenced table is missing:

- Identify its owner.
- Document the exact dependency.
- Do not create a replacement table.
- Do not remove the required foreign key to make migrations pass.
- Do not modify another team's entities.
- Defer the dependent migration execution until the required schema exists.

If the TypeORM relationship mapping depends on an unavailable entity, ask me before introducing an alternative representation.

### Part E — TypeORM Entities

Implement the approved persistence entities under the appropriate infrastructure directories:

`backend/src/modules/payments/infrastructure/`

`backend/src/modules/fees/infrastructure/`

Use the existing architecture's naming conventions.

#### Payments

Preserve the approved ERD fields and constraints.

Include the newly approved `commission_rate` column.

Ensure that the persistence model supports:

- Payment identity and references.
- Initiating account.
- Payment status.
- Bill amount.
- Effective service fee.
- Total payable amount.
- Captured commission rate.
- Idempotency key.
- Failure and rejection reasons.
- Required timestamps.
- Documented relationships and constraints.

The idempotency key must be unique per initiating account, as defined in the existing requirements.

This database constraint prepares for Task 07 but does not replace the upcoming idempotency implementation.

Do not implement idempotency request handling in this task.

#### Payment Status History

Support recording:

- The initial Initiated status.
- Subsequent approved status transitions.
- Transition timestamps.
- Documented reasons and references.

Do not implement payment orchestration or automatic status history side effects prematurely.

#### Fee Rules

- Associate fee rules with individual services.
- Support fixed, percentage and tiered fee rules.
- Follow the existing ERD constraints.
- Keep configuration separate from calculation strategies.

#### Promotions

- Preserve the biller relationship.
- Store start and end timestamps.
- Preserve the approved inclusive end-time behavior.
- Follow the existing documented schema.

#### Commissions

- Associate commission records with the appropriate completed payment and agent.
- Support exact monetary values.
- Enforce documented uniqueness requirements.
- Prepare for preventing duplicate commission records.
- Do not create zero commission records in future application operations.

Do not implement actual wallet credits.

#### Fee Income

- Store gross service fee revenue according to the approved definition.
- Follow documented payment relationships and uniqueness constraints.
- Do not introduce a separate net revenue column unless approved.

### Part F — Exact Monetary Persistence

All monetary values must use exact decimal representations.

Requirements:

- Use appropriate PostgreSQL exact numeric types.
- Preserve precision and scale defined in the ERD.
- Use decimal.js for domain calculations.
- Avoid floating-point conversion through JavaScript `number`.
- Ensure serialization and database hydration preserve exact monetary values.
- Treat commission rates as rates, not as rounded monetary amounts.
- Do not apply two-decimal monetary rounding to rate fields automatically.

If numeric precision, scale or rate representation is not defined consistently, ask me before implementing it.

Test decimal conversion and round-trip behavior.

### Part G — Persistence Repositories and Domain Mapping

Implement the persistence repositories and required domain-to-persistence mapping within Person 3's modules.

Keep the domain layer independent of TypeORM.

Support the persistence operations justified by the existing requirements, without introducing speculative features.

Ensure that saved payments can be restored using their persisted lifecycle status.

A restored payment must not incorrectly return to Initiated.

Preserve all existing State Pattern rules.

If lifecycle restoration requires a minimal change to the approved Payment Lifecycle implementation:

1. Explain the required change.
2. Keep existing transition behavior unchanged.
3. Add restoration tests.
4. Run all previous lifecycle tests.
5. Report the exact change.

Prepare repository operations to participate in shared TypeORM transactions when Person 4's configuration and the required Wallet interfaces become available.

Do not implement distributed transactions, independent transaction infrastructure or replacement Wallet repositories.

Do not claim atomic payment and wallet updates are supported until they have been integrated and tested.

### Part H — Database Migrations

Create TypeORM migrations for the approved Person 3 schema, following the team's migration conventions.

Requirements:

- Explicit schema definitions.
- Appropriate primary keys.
- Approved foreign keys.
- Required unique constraints.
- Appropriate indexes justified by documented queries.
- Exact monetary column types.
- Correct dependency ordering.
- Reviewable migration rollback definitions.

Do not enable `synchronize: true`.

Do not use automatic schema synchronization.

Do not run migrations against an existing or shared database without my explicit approval.

Do not execute destructive rollback commands.

If the team has not established a migration convention or shared DataSource configuration, report the missing decision and ask before creating conflicting infrastructure.

### Part I — Seed Data

Prepare seed data for the approved business rules:

| Service | Fee rule |
|---|---|
| Electricity | Fixed 2.50 EGP |
| Water | Fixed 2.50 EGP |
| Mobile top-up | 1.5%, minimum 1.00 EGP |
| Internet | 2.00 EGP up to 200 EGP; 4.00 EGP above 200 EGP |

The default agent commission rate is 40%.

However:

- Do not create Biller Catalog records belonging to Person 2.
- Do not invent biller IDs or service IDs.
- Do not create arbitrary promotions.
- Do not create a Settings table owned by another team member.
- If commission rate configuration belongs to a shared Settings module, document the required default for its owner.
- Do not execute seed scripts against an existing database without approval.

If required service records are missing, prepare the seed data definition and document the dependency rather than inserting invalid references.

### Part J — Testing and Validation

Implement appropriate persistence tests covering:

- Entity mapping.
- Exact decimal serialization and hydration.
- Payment status restoration.
- Commission rate preservation.
- Status history mapping.
- Fee rule persistence mapping.
- Documented uniqueness constraints.
- Required relationships and constraints.
- Compatibility with existing domain calculations.

Once a safe, dedicated PostgreSQL test database is available and explicitly approved, validate:

- Migration execution from a clean database.
- Saving and loading payment records.
- Correct decimal round trips.
- Duplicate idempotency key constraint behavior.
- Foreign key enforcement.
- Transaction participation.
- Persisted payment status restoration.
- Migration rollback in the disposable test environment, if separately approved.

Do not substitute SQLite or an in-memory database and claim that PostgreSQL integration has passed.

If PostgreSQL is unavailable, clearly distinguish:

- Tests that were actually executed.
- Tests implemented but not executed.
- Constraints that were inspected but not verified.
- Integration checks blocked by missing dependencies.

Run all existing automated tests, lint, build and coverage.

### Strict Scope and Restrictions

- Work exclusively within Person 3's assigned scope.
- Do not modify other team members' modules.
- Do not create tables owned by Person 1, Person 2 or Person 4.
- Do not modify shared database configuration or AppModule without separate approval.
- Do not modify Docker, Docker Compose or CI/CD.
- Do not connect to an existing local or shared database without approval.
- Do not execute migrations or seed scripts against an existing database.
- Do not remove foreign keys to bypass missing dependencies.
- Do not invent identifiers, schema fields, configuration values or business decisions.
- Do not implement Payment Idempotency application logic yet.
- Do not implement Payment Orchestration.
- Do not implement refunds, retries or callbacks.
- Do not implement wallet operations or commission credits.
- Do not create REST endpoints.
- Do not modify the ERD or architecture documents yet; record the necessary updates.
- Do not expose database credentials or secrets.
- Do not stage or commit the assignment PDF.
- Do not push, pull, merge or rebase.
- Only the approved Task 05 local commit is authorized.
- Do not commit Task 06 before my review.
- Never fabricate execution results or implementation evidence.
- Ask me before resolving any unclear requirement.
- Do not expand the scope without explicit approval.

### Required Final Report

Provide:

1. Task 05 finalization and commit hash.
2. Docker and PostgreSQL readiness.
3. Shared TypeORM configuration status.
4. Dependency installation results.
5. Data ownership and foreign key dependency inventory.
6. Entity implementation summary.
7. All created and modified files.
8. Exact monetary persistence approach.
9. Repository and domain mapping implementation.
10. Payment lifecycle restoration behavior.
11. Migration files and execution status.
12. Seed data and unresolved dependencies.
13. Actual PostgreSQL integration test results, if authorized and executed.
14. Full regression test results.
15. Lint, build and coverage.
16. Required future changes to the ERD and architecture documents.
17. Dependencies and actions required from Persons 1, 2 and 4.
18. Remaining blockers and unresolved questions.
19. Git status.
20. Confirmation that no other team member's code was modified.

### Completion Gate

Complete Task 06 only, including the explicitly approved Task 05 finalization.

If database readiness or cross-module dependencies prevent full completion, report Task 06 as partially completed or blocked, rather than claiming successful persistence.

Do not begin Task 07 Payment Idempotency or any subsequent task.

Stop after presenting the report and wait for my explicit review and approval.
