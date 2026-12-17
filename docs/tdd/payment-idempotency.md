# TDD Evidence: Payment Idempotency

| | |
|---|---|
| Module | Payment Processing (Person 3) |
| Date | 2026-12-16 |
| AI tool | Claude Code (Claude Opus 5.5) |
| Test database | Temporary PostgreSQL 18.6 with stand-in tables for the other modules |

## 1. Requirement and problem

Hard case 1 of the student brief: the mobile app sends the same payment twice because the network was slow. The result must be one payment and one charge, and the second request returns the first result.

US-10 adds that keys are unique per initiating account, and that the same key with different payment data is rejected.

Checking for an existing payment and then inserting is not enough. Two requests can both check before either one inserts.

## 2. Commits

| Stage | Commit | Idempotency tests | Other tests |
|---|---|---|---|
| RED | `9433535525e7baee5b41a442d3df4b021f648b04` | 16 failed, 5 passed | 185 passed |
| GREEN | `994f8a05c8a2b1082f2d23543c28a9f28567bb24` | 21 passed | 185 passed |
| REFACTOR | `e8107ce0371969fd27666fc9ab4ee74714b054b4` | 21 passed | 191 passed |

`create-payment.integration.spec.ts` is identical in all three commits.

To repeat a stage, check out its commit and run `npm test` in `backend/` with `TEST_DATABASE_URL` set to a disposable PostgreSQL database. Without that variable the tests are skipped, so the pipeline does not show the RED failures.

## 3. RED

The RED commit contains the tests and a stub. The stub saves every request and does nothing about duplicates, so the tests compile, connect and run. The 16 failures come from the missing behavior. The first one:

```text
● createPayment idempotency on PostgreSQL › returns the existing payment for an identical request

  QueryFailedError: duplicate key value violates unique constraint "uq_payments_initiator_idempotency_key"

    at PostgresQueryRunner.query (driver/postgres/PostgresQueryRunner.ts:346:19)
    at InsertQueryBuilder.execute (query-builder/InsertQueryBuilder.ts:166:33)
    at PaymentRepository.insert (modules/payments/infrastructure/payment.repository.ts:24:5)
    at modules/payments/application/create-payment.ts:12:5
    at EntityManager.transaction (entity-manager/EntityManager.ts:159:28)
    at Object.<anonymous> (modules/payments/application/create-payment.integration.spec.ts:86:12)
```

A conflicting request failed with the wrong error:

```text
Expected constructor: IdempotencyConflictError
Received constructor: QueryFailedError
```

The 5 tests that passed were expected to pass. They cover a first request, independent accounts, independent keys, unrelated constraints, and a first request that is undone.

## 4. GREEN

`createPayment` inserts the payment and its first history record. The database constraint on initiator and key decides which request wins:

- If the insert succeeds, the result is `created: true`.
- If the insert violates that constraint, the saved payment is loaded and compared. The same request returns it with `created: false`. Different data throws `IdempotencyConflictError`.
- Any other database error is passed on.

A duplicate key aborts a PostgreSQL transaction. The insert therefore runs in its own transaction, or in a savepoint when the caller already has one, so the caller can continue.

`INSERT ... ON CONFLICT DO NOTHING` was considered. TypeORM can only generate it without naming a constraint, which would also hide other conflicts, such as a repeated payment reference.

## 5. REFACTOR

| Problem in the GREEN code | Change |
|---|---|
| The application code knew a PostgreSQL constraint name | Moved to the repository as `isIdempotencyKeyViolation` |
| The comparison rule could be tested only with a database | Moved to the domain as `isSameRequest`, with 6 tests that run without a database |
| Two specs repeated the same stand-in tables | Both use `backend/test/test-database.ts` |

## 6. How requests are compared

| Compared | Not compared |
|---|---|
| Beneficiary, biller, service, bill inputs, amount | Payment ID, reference, timestamps, service fee, commission rate, funding wallet |

The values on the right are calculated or chosen by the server. `350` equals `350.00`, and the order of bill inputs does not matter.

## 7. Concurrency tests

The overlap tests use separate connections. The first transaction stays open until PostgreSQL reports that the second request is blocked by it. Only then does the first one finish.

| Second request | Result |
|---|---|
| Identical, first commits | Returns the first payment |
| Different data, first commits | Rejected |
| Identical, first is rolled back | Creates the payment |
| Ten identical requests at once | One payment |

Three protections were removed one at a time to check the tests. Without the unique constraint 17 tests failed, without the comparison 7 failed, and without the savepoint 1 failed. All were restored.

## 8. Limits

- The tests do not use the real tables of the other modules. The three stages above ran on PostgreSQL 18.6. The same tests passed later on PostgreSQL 17.12.
- The test that runs a payment workflow once uses a fake. It does not prove that a wallet is charged once.
- Holding funds is not part of `createPayment` yet. Payment and wallet changes are not atomic until they share one transaction.

## 9. Files

- `backend/src/modules/payments/application/create-payment.ts`
- `backend/src/modules/payments/application/create-payment.integration.spec.ts`
- `backend/src/modules/payments/domain/payment.ts` and `payment.spec.ts`
- `backend/src/modules/payments/domain/idempotency-conflict.error.ts`
- `backend/src/modules/payments/infrastructure/payment.repository.ts`
- `backend/test/test-database.ts`

## 10. AI prompt

Parts of the task prompt, quoted as written:

> Write automated tests covering the approved idempotency behavior.
>
> Demonstrate that the new behavioral tests fail because the required functionality is missing.
>
> Implement the minimum production code required to make the RED tests pass.
>
> If a unique constraint violation occurs, handle it correctly without continuing to use an aborted PostgreSQL transaction.
>
> Do not interpret unrelated database constraint violations as successful duplicate requests.
>
> Refactor only where an actual improvement is justified.

Full prompt: [task-07-payment-idempotency.md](../prompts/task-07-payment-idempotency.md)

## 11. Person 3's critique and verdict

**Accepted with limitations** (2026-12-17).

The TDD evidence and database concurrency tests are satisfactory, but preventing duplicate payment records does not yet prove that the wallet is charged only once. This must be verified during integration.
