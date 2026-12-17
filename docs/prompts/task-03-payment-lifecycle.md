# PayLink — Phase 2 — Person 3
## Task 03: Payment Lifecycle and State Design Pattern

### Context

Task 01 and Task 02 have been reviewed and approved.

The baseline installation, lint, build and all 13 existing tests passed successfully. The working tree is clean.

We will implement the Payment Lifecycle before Fees because it does not require database persistence, external integrations or unresolved financial decisions.

### Approved Technical Decisions

- Backend: NestJS and TypeScript.
- Database: PostgreSQL with TypeORM.
- Money calculations: decimal.js.
- Architecture: Layered Modular Monolith.
- Testing: Jest.
- Branch: `beshoy-robert`.
- Follow the architecture document's folder structure.

Do not install or configure TypeORM or decimal.js in this task.

### Source of Truth

Review the official assignment brief, if provided, and the following existing documents:

- `docs/requirements.md`
- `docs/architecture.md`
- `docs/design/payment_state_diagram.puml`
- `docs/design/domain-class.puml`
- `docs/design/pay_bill_sequence.puml`
- `docs/design/failed_payment_refund_sequence.puml`

If the official brief is unavailable or the documents contain conflicting requirements relevant to this task, report the issue and ask me before implementing the affected behavior.

Never silently resolve a conflict or invent a business rule.

### Task Objective

Implement the domain-level Payment Lifecycle using the State Design Pattern.

Keep the implementation independent of NestJS controllers, databases, Wallet, Biller Integration and Notifications.

### Approved Payment States

- Initiated
- FundsHeld
- Rejected
- SentToBiller
- Completed
- Failed
- Unknown
- Refunded

### Allowed State Transitions

| Current state | Allowed next state |
|---|---|
| Initiated | FundsHeld |
| Initiated | Rejected |
| FundsHeld | SentToBiller |
| SentToBiller | Completed |
| SentToBiller | Failed |
| SentToBiller | Unknown |
| Unknown | Completed |
| Unknown | Failed |
| Failed | Refunded |

All other transitions must be rejected.

Completed, Rejected and Refunded are terminal states.

Unknown must never transition directly to Refunded. An Unknown payment can only become Completed or Failed after its outcome has been established.

The lifecycle must represent state transitions only. It must not perform actual wallet operations, refunds, network requests or retry scheduling.

### Implementation Requirements

1. Review the documented Payment domain model.
2. Create the required domain files under `backend/src/modules/payments/domain/`.
3. Define the payment statuses and domain operations using TypeScript.
4. Because no previous Payment implementation exists, establish a minimal working lifecycle implementation before applying the State Pattern.
5. Write automated tests against the documented lifecycle.
6. Preserve the actual initial implementation as before-refactoring evidence.
7. Refactor the implementation using the State Design Pattern.
8. Ensure state-specific behavior is encapsulated appropriately. Do not merely rename an enum or transition map as the State Pattern.
9. Run the same behavioral tests before and after refactoring to verify Pass-to-Pass behavior.
10. Keep the final implementation simple, maintainable and consistent with the approved architecture.

Do not fabricate a pre-existing implementation or historical evidence. Clearly identify the initial implementation as newly created during this task.

### Required Tests

- A new payment starts in Initiated.
- Every documented allowed transition succeeds.
- Unsupported transitions are rejected.
- Invalid transitions do not change the current state.
- Completed is terminal.
- Rejected is terminal.
- Refunded is terminal.
- Unknown cannot transition directly to Refunded.
- Unknown can transition to Completed or Failed.
- Failed can transition to Refunded.

Test the documented lifecycle comprehensively without adding unsupported business behavior.

### Design Pattern Evidence

Preserve the following for the assignment documentation:

- The problem addressed by the State Pattern.
- The actual code before refactoring.
- The AI refactoring prompt and generated proposal.
- The actual final implementation.
- Test results before and after refactoring.
- A proposed explanation of benefits and trade-offs.
- Any risks, unnecessary complexity or questionable AI suggestions for my review.

Do not invent human critiques, rejected AI suggestions or Git history. I will review the proposed evidence and provide my own critique.

### Strict Scope and Restrictions

- Work exclusively within Person 3's Payment Lifecycle scope.
- Do not implement Fees, Promotions or Commissions.
- Do not implement payment idempotency yet.
- Do not implement Payment Orchestration.
- Do not implement actual wallet holds, captures or releases.
- Do not implement callbacks, retries or refund processing.
- Do not create REST endpoints.
- Do not configure TypeORM, PostgreSQL or database migrations.
- Do not install new dependencies.
- Do not modify AppModule or shared application configuration.
- Do not modify other team members' modules.
- Do not fix Person 1's existing issues.
- Do not modify Docker, Compose or CI/CD.
- Do not change approved architecture decisions.
- Do not modify existing diagrams or architecture documents yet.
- Do not commit, push, merge or rebase.
- If any unclear decision affects implementation, stop the affected work and ask me first.
- Do not expand the scope without my explicit approval.

### Validation

After implementation, run:

- The new Payment Lifecycle tests.
- All existing automated tests.
- The existing lint command.
- The existing build command.
- Domain coverage using the available Jest configuration.
- Git status and diff inspection.

Report actual execution results only.

### Required Final Report

1. Implementation summary.
2. All created and modified files.
3. Explanation of the State Pattern implementation.
4. Actual code before and after refactoring.
5. Allowed and rejected transition behavior.
6. Test results before and after refactoring.
7. Full regression test results.
8. Lint, build and coverage results.
9. Design pattern evidence and proposed critique.
10. Remaining issues and unresolved decisions.
11. Git status.
12. Confirmation that no other team member's modules were modified.

### Completion Gate

Complete Task 03 only.

Do not begin Fees, Promotions, Persistence, Idempotency or any subsequent task.

Stop after presenting the report and wait for my explicit review and approval.
