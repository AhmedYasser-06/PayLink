# PayLink — Final Report

Team PayLink: Madonna Gergis, Andrew Wael, Beshoy Robert, Ahmed Yasser. Repository `github.com/AhmedYasser-06/PayLink`, tag `final`. Counts and results were taken from the CI run and test output named in each section.

## 1. Introduction and scope

PayLink lets a customer pay utility and top-up bills from a prepaid wallet. A payment holds the money, calls the biller, then captures the money on success or releases it on failure. The system runs against three mock billers: ElectroCo (REST/JSON, API v2 with signed requests and piasters), AquaCo (XML) and TopUpNet (answers by callback). Around the payment sit accounts and fraud checks, fees and commissions, notifications, audit, and a daily reconciliation against the biller's settlement file.

**Committed and built:** all six modules of the brief, the eight hard cases, six design patterns (the brief asks for five), three ADRs, the ElectroCo v2 change, an event-driven Notifications and Reconciliation, and the CI/CD pipeline with a local deploy and rollback. **Deferred:** refunds of payments that already completed, the NetCo batch biller, and real SMS, email and push providers (section 9). Requirements and priorities are in `docs/requirements.md`.

## 2. Architecture overview

PayLink is a layered modular monolith: one NestJS application and one PostgreSQL database, plus two workers (Notifications and Reconciliation) that receive events through Redis. Every module owns its own tables; other modules call it through an interface, never its tables (`docs/architecture.md` §4).

| Decision | Choice and reason | ADR |
|---|---|---|
| Architecture style | Layered modular monolith, because one payment changes several modules in one transaction | `docs/adr/ADR-001-architecture-style.md` |
| Module communication | Direct calls for money, events for side effects, so an SMS failure never affects a payment | `docs/adr/ADR-002-module-communication.md` |
| Data ownership | One database, one owner per table: normal transactions with clear responsibility | `docs/adr/ADR-003-data-ownership.md` |

**How a payment works.** The fee, the fraud checks and the hold are saved in one transaction. The biller is called outside any transaction. The result is saved in a new transaction. If the biller does not answer, the payment becomes `Unknown`, the money stays held, and the biller is asked again after 1, 5 and 15 minutes.

**Phase 2 evolution.** Before, Notifications were called inside the application. Now, after the payment's transaction commits, the app publishes `payment.completed` or `payment.failed` to Redis; the notifications worker sends SMS, email and push and retries failures. A new settlement file publishes `settlement.file.received`; the reconciliation worker compares it and publishes `reconciliation.report.ready`. Both workers run as their own services in `docker-compose.yml`. The trade-offs are in `docs/quality-analysis.md`.

Quality attributes, measured on one laptop (Intel i7-14700HX, 16 GB, PostgreSQL 17.12; `loadtest/README.md`, `docs/quality-analysis.md`):

| Test | Payments | Failed requests | 95% faster than | Slowest |
|---|---|---|---|---|
| 100 payments a second for 1 minute | 6001, all completed | 0 | 26.8 ms | 69 ms |
| Same, while AquaCo does not answer | 5401 ElectroCo completed, 600 AquaCo | 0 | 29.6 ms (ElectroCo) | 78 ms |

During the outage, all 600 AquaCo payments became `Unknown` after the 10-second limit and their 7,500.00 EGP stayed held; none was refunded, and ElectroCo payments were almost as fast as without it. After both tests there was no payment with two holds or two captures, no wallet below zero, exactly one capture per completed payment, and an audit record for every ledger entry. The first run found a real bug: the code that announces a saved payment held one database connection while waiting for another, so all 10 connections blocked and the app hung. It now runs after the connection is released, and a test covers it.

## 3. Pattern catalogue

| Pattern | Problem it solves | Folder / file | Owner | Status |
|---|---|---|---|---|
| Chain of Responsibility | Fraud checks (blocked, limits, velocity) run in a fixed order with clear rejection reasons | `backend/src/accounts-wallet/payment-checks.ts` | Person 1 | Implemented, note in `docs/patterns/chain-of-responsibility.md` |
| Adapter | Billers speak REST/JSON, XML and callbacks | `backend/src/modules/billers/infrastructure/*.adapter.ts` | Person 2 | Implemented, note in `docs/adapter-and-factory.md` |
| Factory | Pick the right biller adapter without branching in payments | `backend/src/modules/billers/infrastructure/biller-adapter.factory.ts` | Person 2 | Implemented, same note |
| Strategy | Fixed, percentage and tiered fees plus the promotion override | `backend/src/modules/fees/domain/fee-strategy.ts` | Person 3 | Implemented, note in `docs/patterns/strategy-fee-calculation.md` |
| State | Payment lifecycle allows only legal transitions | `backend/src/modules/payments/domain/payment-state.ts`, `payment-lifecycle.ts` | Person 3 | Implemented, note in `docs/patterns/state-payment-lifecycle.md` |
| Observer | Notifications react to payment events without coupling to payment code | `backend/src/events/`, `backend/src/notifications/` | Person 4 | Implemented, note in `docs/patterns/observer.md` (`InProcessEventBus` / `RedisEventBus`, `NotificationService`) |

Each linked note has the problem, the code before, the AI prompt and answer, our critique of the answer and the final code. Adapter and Factory are one note because the factory only chooses among the adapters.

## 4. Tests and coverage results

**Result.** CI run [50298549964](https://github.com/AhmedYasser-06/PayLink/actions/runs/50298549964) on `main` (`52ec0ee`, 2026-12-18), with PostgreSQL 17: 44 test suites passed (1 skipped), 390 tests passed and 1 skipped (a Redis test). Coverage: lines 91.1% (1363/1496), statements 91.38%, branches 83.6%, functions 88.76%; the pipeline fails below 70%. The same run built the images and the `deploy` job finished green.

**The eight hard cases** (section 2.7 of the brief), each with an automated test:

| # | Situation | Test | Result |
|---|---|---|---|
| 1 | Same payment twice | `payments.module.integration.spec.ts`: "case 1" (twice, and after a rollback) | Pass |
| 2 | ElectroCo answers after 12 s | same file, "case 2": Unknown, money held | Pass |
| 3 | AquaCo refuses | same file, "case 3": Failed, hold released, reason kept | Pass |
| 4 | Two payments, money for one | same file, "case 4": one succeeds, balance never negative | Pass |
| 5 | SMS provider down | `notification-retry.spec.ts`: undelivered after 1 + 3 attempts, payment still resolves | Pass |
| 6 | Callback twice | same integration file, "case 6": completes once | Pass |
| 7 | Settlement lists a Failed payment | `reconciliation/compare.spec.ts`: flagged, not changed | Pass |
| 8 | New biller | `billers/infrastructure/new-biller.spec.ts`: configuration only | Pass |

The integration tests use the real login, accounts, wallet, fraud checks and settings; the biller, interaction log and audit records are fakes. Not proven by these tests: the customer-facing message for hard case 2, the SMS with the reason for hard case 3 (the notifications worker sends it, but no automated test covers that path end to end), and the real AquaCo format.

**TDD evidence** (failing test first, then the code, then the cleanup):

| Feature | Failing test | Code | Cleanup |
|---|---|---|---|
| Payment idempotency | `9433535` | `994f8a0` | `e8107ce` |
| Notification retry | `32a51ac` | `94e06f0` | `a60162b` |
| Wallet concurrency | `9c154e4` | `431e86f` | none |
| Audit of ledger movements | `6b73bf0` | `32c0bdf` | none |

Details for idempotency are in `docs/tdd/payment-idempotency.md`. Person 2's biller tests were staged as separate commits and are not a real red-green cycle (section 6).

## 5. CI/CD pipeline and deployment

**Pipeline** (`.github/workflows/ci.yml`). On every push and pull request, job `build-lint-test` runs on a GitHub-hosted runner with a PostgreSQL 17 service container: `npm ci`, `npm run lint` (oxlint), `npm run build`, `npm run test:cov` (Jest; fails below 70% lines on domain logic), a coverage table in the job summary, the coverage report as an artifact, and `docker compose build` for every image. The database tests use their own throwaway schema, so they need no migrations or secrets.

**Deploy.** On a push to `main` (or a manual run), job `deploy` runs on our self-hosted runner `paylink-local` (Windows laptop, Docker Desktop, Git Bash). `scripts/deploy.sh` tags the running images as `:previous`, runs `docker compose up -d --build`, and `scripts/healthcheck.sh` polls `/health` for 60 seconds. The app runs every migration on startup.

**Rollback.** A failed health check runs `scripts/rollback.sh`, which brings back the `:previous` images and the job turns red. We never roll back financial data: migrations only add, and a fix goes forward. Manual steps are in `docs/deployment.md` §5. Tested on 2026-12-17 by deploying a build that crashed on startup: the health check failed after 60 seconds, the previous images came back and `/health` was ok again.

**Results.** First automatic deploy from a merge: run 50089752649 (PR #13), all containers healthy. After the wiring (PR #15) the deployed stack serves 31 endpoints over 22 tables, with the three mock billers in compose. Latest run on `main`, [50298549964](https://github.com/AhmedYasser-06/PayLink/actions/runs/50298549964): `build-lint-test` success (coverage 91.1% lines, uploaded as the `coverage` artifact) and `deploy` success, its log ending in `deploy ok`.

**Problems we hit.** The first deploy failed because `shell: bash` on the Windows runner resolved to the WSL launcher, which has no Linux distribution; the runner now starts with Git Bash first on its PATH. Queued deploys waited forever while the runner was off. A teammate's direct push to `main` broke CI; the deploy job did not run because it needs the tests to pass, so nothing broken was deployed (fixed in PR #14).

**Deployment comparison** (`docs/deployment-comparison.md`). Local Compose costs nothing and is what the brief asks for, but has one disk and no failover. A single cloud VM is the same shape and scales only vertically. A managed container service with managed PostgreSQL costs about 2.5 times the VM but autoscales, survives a zone failure and gives tested backups and a secret store. Recommendation: local Compose for this project; the managed service for a real launch with customer money.

## 6. Lessons about AI

Counted from `docs/prompt-log.md` on 2026-12-18. One entry can be both fixed and rejected, so the verdict rows do not add up to the total.

| Measure | Phase 1 | Phase 2 | Total |
|---|---|---|---|
| Logged AI interactions | 9 | 45 | 54 |
| Entries with a fixed answer | 3 | 15 | 18 |
| Entries with a rejected suggestion | 1 | 3 | 4 |
| Accepted with no correction | 6 | 27 | 33 |
| Pending review | 0 | 1 | 1 |

Tools: Claude Code 33, Claude 10, Gemini 6, ChatGPT 3, not recorded 2.

**Where AI helped.** Boilerplate and wiring (Docker, CI, NestJS modules), first drafts of diagrams, ADRs and tests, and reviews that found real gaps: inconsistent diagrams, Phase 2 items nobody owned, the app that loaded only 4 of its modules.

**Where it was wrong** (Person 4's entries):
- It reported work as done that had never run: the deploy and rollback scripts, and a Phase 1 "done" without counting the NFRs. We now run everything before accepting it.
- It left the Visual Studio `.gitignore` unchanged and needed a second prompt.
- It counted the brief's midterm date as ours.
- Hidden coupling: the first event publisher could fail a payment when a notification lookup failed. Our integration tests caught it.
- It wrote a guessed GitHub @-mention in a PR, which could notify a stranger.
- Agents built an Audit module that nothing called, so no money movement was audited until we wired it.

**Lesson.** The AI is fast and confident, and "done" from it means "written", not "works". Every accepted entry above was run, tested or deployed by us first.

**Person 2 (Biller Integration and Reconciliation).** Eight prompt-log entries, one per part: tables and normalization, adapters, factory, mocks and APIs, ElectroCo v2, reconciliation and admin billers. Each part had its own prompt, tests and commit.
- **Where it helped:** one part at a time kept the ElectroCo v2 change small and provable: 8 files, all in the biller module, its mock and configuration (section 7).
- **Where it was wrong:** it invented what the brief does not define: the biller request and response formats, the AquaCo error codes, the TopUpNet callback fields, the ElectroCo v2 signing and the settlement file format. These are documented as assumptions in `docs/biller-contracts.md`. It wrote tests and code together, so the test-first order was staged with separate commits and is not a real red-green cycle. Our branch was built on an older `main`, and merging it caused conflicts that broke CI until PR #14.
- **Lesson:** tell the AI to list what is missing before it writes code instead of filling the gaps, name the files it must not touch, and start every part from the latest `main`.

**Person 3 (Payment Processing, Fees and Architecture).** Twenty Phase 2 prompt-log entries: 14 accepted (8 of them with limitations), 5 fixed, 1 rejected and 1 waiting for review (an entry can carry two verdicts).
- **Where it helped:** tests for rare situations, such as simultaneous callbacks and crashes. A test of failed saving also showed that the in-memory wallet could capture a payment twice. Both refactorings (State, Strategy) kept the same tests green before and after: 61 and 16.
- **Where it was wrong:** it recommended RabbitMQ when Person 4 had already built Redis (rejected). It wanted to reject a payment when the total changed, but the customer should confirm the new total. It assumed every TopUpNet callback contains our reference.
- **Lesson:** passing tests with fakes do not prove the whole system works. We trusted the payment flow only after it ran against real PostgreSQL, the real wallet and the real settings.

## 7. Change request evidence

**The change.** ElectroCo announced API v2: field names change, amounts move from pounds to piasters and every request is signed. We absorbed it in one commit, `97db85a` (2026-12-17, branch `Andrew`, merged into `main` with merge commit `e6f0c22`). The v2 contract is our own assumption, because the brief only summarizes it (`docs/biller-contracts.md`).

**Files changed** (`git show --stat 97db85a`: 8 files, 116 insertions, 40 deletions):

| File | What changed |
|---|---|
| `backend/src/modules/billers/infrastructure/electroco.adapter.ts` | v2 paths and fields, piasters, HMAC-SHA256 signature |
| `backend/src/modules/billers/domain/biller-response.ts` | `normalizeElectroCo` reads the v2 fields (the AquaCo and TopUpNet functions in the file are unchanged) |
| `backend/src/modules/billers/domain/biller-response.spec.ts` | v2 normalization tests |
| `backend/src/modules/billers/infrastructure/biller-adapters.spec.ts` | v2 tests: signed request, piasters |
| `mocks/biller-mock.js` | the ElectroCo mock speaks v2 and checks the signature |
| `docker-compose.yml` | `ELECTROCO_SECRET` for the app and the mock |
| `docs/biller-contracts.md` | v2 contract |
| `docs/change-request-electroco-v2.md` | the change request note |

**Not changed.** Payments, fees, wallet, notifications, audit, settings, and the AquaCo and TopUpNet adapters. Payments still works in pounds through `BillerPort`: only the ElectroCo adapter converts to piasters.

**Proof for hard case 8.** `git show --stat 97db85a` lists only the files above, and every one is in the biller module, the mock, the configuration or the docs. To check it again: `git diff --name-only 97db85a~1 97db85a`. For a new biller, the change is one adapter, one line in `biller-adapter.factory.ts` and database rows.

**Limits.** The v2 signing and field names were not given by the instructors. We tested v2 against our own mock, not a real ElectroCo service. There is no PR number for this change, because the `Andrew` branch was merged directly.

## 8. Who led what

Roles rotated between phases as the brief requires. **Phase 1:** Madonna Gergis led requirements and business analysis, Andrew Wael UML and behavioral design, Beshoy Robert architecture and database design, and Ahmed Yasser DevOps and the final submission. **Phase 2:**

| Person | Name | Led in Phase 2 | Main folders |
|---|---|---|---|
| Person 1 | Madonna Gergis | Accounts, wallet and ledger, fraud checks (Chain of Responsibility), wallet concurrency (TDD) | `backend/src/accounts-wallet/` |
| Person 2 | Andrew Wael | Biller catalog and admin, ElectroCo/AquaCo/TopUpNet adapters (Adapter, Factory), mock billers, ElectroCo v2 change, reconciliation, normalization (TDD) | `backend/src/modules/billers/`, `backend/src/modules/reconciliation/`, `mocks/` |
| Person 3 | Beshoy Robert | Payment processing (State), fees and commissions (Strategy), idempotency (TDD), ADRs and quality analysis | `backend/src/modules/payments/`, `backend/src/modules/fees/`, `docs/adr/` |
| Person 4 | Ahmed Yasser | Events and Redis workers, notifications (Observer, retry TDD), audit, settings, Docker, CI/CD and deployment, integration of all modules, CLI | `backend/src/events/`, `notifications/`, `audit/`, `settings/`, `app.module.ts`, `.github/`, `scripts/`, `cli/` |

## 9. Limitations and future work

**Simulated or in memory.** The billers are our own mocks, and the v2 signing, error codes and callback fields are assumptions (`docs/biller-contracts.md`). Notifications and their retry state, and runtime changes to the settings, live in memory and are lost on restart. The reconciliation input is a file we defined ourselves.

**Known risks.**
- Redis pub/sub keeps no events: an event published while a worker is down is lost. The transactional outbox is proposed in `docs/architecture.md` but not built.
- The settings endpoints (`PUT /settings/:key`) have no login guard, so anyone who can reach the API can change fees, limits and timeouts. The audit endpoints are guarded.
- Service fees exist in two places (settings and `fee_rules`). We propose `fee_rules` as the only source.
- The wallet and payment code was tested on one application instance only; several instances are not proven.
- The deploy runs on one laptop with one disk and no failover (`docs/deployment-comparison.md`).

**Deferred.** Refund of a payment that already completed, the NetCo batch biller, limits on wrong login attempts, and a real SMS, email and push provider.

**Future work.** Build the outbox and consumer deduplication, guard the settings endpoints, persist notifications and settings, move to a managed container service with managed PostgreSQL for a real launch.
