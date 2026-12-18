# PayLink — Final Report Outline (max 15 pages)

Skeleton for the Phase 2 final report. Each section has an owner and a page budget; the budgets add up to 15. Replace every `TODO` before submission, and do not claim a result unless the CI run or test output proves it.

| # | Section | Owner | Pages |
|---|---|---|---|
| 1 | Introduction and scope | Person 3 | 0.5 |
| 2 | Architecture overview | Person 3 (with Person 4 for evolution) | 2.5 |
| 3 | Pattern catalogue | Each pattern's owner; Person 3 compiles | 3 |
| 4 | Tests and coverage results | Person 1 compiles; each owner adds their module | 2 |
| 5 | CI/CD pipeline and deployment | Person 4 | 2 |
| 6 | Lessons about AI (with numbers) | Person 4 compiles; everyone contributes | 2 |
| 7 | Change request evidence | Person 2 | 1.5 |
| 8 | Who led what | Person 4 | 0.5 |
| 9 | Limitations and future work | Person 3 | 1 |

## 1. Introduction and scope — Person 3

PayLink lets customers and agents pay electricity, water and mobile bills from an EGP wallet. It talks to three simulated billers with different protocols: ElectroCo (REST and JSON), AquaCo (XML) and TopUpNet (answers later by callback). The hard part is money: a payment must never be charged twice, a balance must never go below zero, and a payment whose biller does not answer must keep its money held until the result is known.

**Built:** every Must requirement in `docs/requirements.md`, including login and roles, the ledger wallet, the payment life cycle, fees, promotions and commissions, the three billers, callbacks, status queries, notifications, the audit log and reconciliation.

**Deferred:** refunds of completed payments (US-27, Could), the admin's daily totals (US-28, Could) and the NetCo batch file, which the brief marks as optional.

## 2. Architecture overview — Person 3, with Person 4 for the evolution

PayLink is one NestJS application, split into modules with their own layers, plus two workers that receive events through Redis. All modules share one PostgreSQL 17 database, and each table has one owning module.

| Decision | Why | Record |
|---|---|---|
| Layered modular monolith | A payment changes the wallet, the payment and the fee records in one transaction | [ADR-001](adr/ADR-001-architecture-style.md) |
| Direct calls for money, events for side effects | A failing SMS must never slow down or undo a payment | [ADR-002](adr/ADR-002-module-communication.md) |
| One database, one owner per table | Normal transactions and foreign keys, with clear responsibility | [ADR-003](adr/ADR-003-data-ownership.md) |

**How a payment works:** in one transaction, Payments checks the request, calculates the fee, runs the fraud checks and holds the money. It then calls the biller outside any transaction, and saves the result in a new transaction. If the biller does not answer within 10 seconds, the payment becomes `Unknown`, the money stays held, and the biller is asked again after 1, 5 and 15 minutes. Only Payments changes a payment's status; Reconciliation sends it evidence.

The trade-offs for performance, availability and modifiability are in [quality-analysis.md](quality-analysis.md).
- Phase 2 evolution (Person 4): Notifications and Reconciliation moved to event-driven workers over Redis pub/sub; the domain events (`payment.completed`, `payment.failed`, `settlement.file.received`, `reconciliation.report.ready`); a before/after diagram.
- Quality attributes: measured results for the 100 payments/s load test, the biller outage test and audit coverage. TODO: insert numbers from the actual runs.

## 3. Pattern catalogue — TODO each owner

| Pattern | Problem it solves | Folder / file | Owner | Status |
|---|---|---|---|---|
| Chain of Responsibility | Fraud checks (blocked, limits, velocity) run in a fixed order with clear rejection reasons | `backend/src/accounts-wallet/payment-checks.ts` | Person 1 | Implemented; pattern note missing |
| Adapter | Billers speak REST/JSON, XML and callbacks | `backend/src/modules/billers/infrastructure/*.adapter.ts` | Person 2 | Implemented; note `docs/adapter-and-factory.md` still needs the real AI prompt and answer |
| Factory | Pick the right biller adapter without branching in payments | `backend/src/modules/billers/infrastructure/biller-adapter.factory.ts` | Person 2 | Implemented; same note |
| Strategy | Fixed, percentage and tiered fees plus the promotion override | `backend/src/modules/fees/domain/fee-strategy.ts` | Person 3 | Implemented, note in `docs/patterns/strategy-fee-calculation.md` |
| State | Payment lifecycle allows only legal transitions | `backend/src/modules/payments/domain/payment-state.ts`, `payment-lifecycle.ts` | Person 3 | Implemented, note in `docs/patterns/state-payment-lifecycle.md` |
| Observer | Notifications react to payment events without coupling to payment code | `backend/src/events/`, `backend/src/notifications/` | Person 4 | Implemented (`InProcessEventBus` / `RedisEventBus`, `NotificationService`) |

For each pattern, half a page: the problem, the code before, the AI prompt and answer, our critique and the final code (as the brief requires).

## 4. Tests and coverage results — TODO Person 1

- Test counts per module and the CI coverage report (target 70%+ line coverage on domain logic). TODO: paste numbers from the `main` CI run, with its link.
- The eight hard cases from `docs/architecture.md` §11: one row each with the test name and pass/fail.
- TDD evidence: commit links showing test-first commits for at least three features (Person 1 already has `wallet-concurrency.spec.ts` before its implementation on `person1-phase2`).

## 5. CI/CD pipeline and deployment — Person 4

**Pipeline** (`.github/workflows/ci.yml`). On every push and pull request, job `build-lint-test` runs on a GitHub-hosted runner with a PostgreSQL 17 service container: `npm ci`, `npm run lint` (oxlint), `npm run build`, `npm run test:cov` (Jest; fails below 70% lines on domain logic), a coverage table in the job summary, the coverage report as an artifact, and `docker compose build` for every image. The database tests use their own throwaway schema, so they need no migrations or secrets.

**Deploy.** On a push to `main` (or a manual run), job `deploy` runs on our self-hosted runner `paylink-local` (Windows laptop, Docker Desktop, Git Bash). `scripts/deploy.sh` tags the running images as `:previous`, runs `docker compose up -d --build`, and `scripts/healthcheck.sh` polls `/health` for 60 seconds. The app runs every migration on startup.

**Rollback.** A failed health check runs `scripts/rollback.sh`, which brings back the `:previous` images and the job turns red. We never roll back financial data: migrations only add, and a fix goes forward. Manual steps are in `docs/deployment.md` §5. Tested on 2026-12-17 by deploying a build that crashed on startup: the health check failed after 60 seconds, the previous images came back and `/health` was ok again.

**Results.** First automatic deploy from a merge: run 50089752649 (PR #13), all containers healthy. After the wiring (PR #15) the deployed stack serves 31 endpoints over 22 tables, with the three mock billers in compose. TODO: screenshot of a green run with the coverage summary, and of the deploy job log ending in `deploy ok`.

**Problems we hit.** The first deploy failed because `shell: bash` on the Windows runner resolved to the WSL launcher, which has no Linux distribution; the runner now starts with Git Bash first on its PATH. Queued deploys waited forever while the runner was off. A teammate's direct push to `main` broke CI; the deploy job did not run because it needs the tests to pass, so nothing broken was deployed (fixed in PR #14).

**Deployment comparison** (`docs/deployment-comparison.md`). Local Compose costs nothing and is what the brief asks for, but has one disk and no failover. A single cloud VM is the same shape and scales only vertically. A managed container service with managed PostgreSQL costs about 2.5 times the VM but autoscales, survives a zone failure and gives tested backups and a secret store. Recommendation: local Compose for this project; the managed service for a real launch with customer money.

## 6. Lessons about AI — Person 4 compiles, everyone adds one lesson

Counted from `docs/prompt-log.md` on 2026-12-18 (recount before submission). One entry can be both fixed and rejected, so the verdict rows do not add up to the total.

| Measure | Phase 1 | Phase 2 | Total |
|---|---|---|---|
| Logged AI interactions | 9 | 33 | 42 |
| Entries with a fixed answer | 3 | 14 | 17 |
| Entries with a rejected suggestion | 1 | 4 | 5 |
| Accepted with no correction | 6 | 16 | 22 |

Tools: Claude Code 29, Gemini 6, ChatGPT 3, Claude (chat) 2, not recorded 2.

**Where AI helped.** Boilerplate and wiring (Docker, CI, NestJS modules), first drafts of diagrams, ADRs and tests, and reviews that found real gaps: inconsistent diagrams, Phase 2 items nobody owned, the app that loaded only 4 of its modules.

**Where it was wrong** (Person 4's entries; each owner adds theirs):
- It reported work as done that had never run: the deploy and rollback scripts, and a Phase 1 "done" without counting the NFRs. We now run everything before accepting it.
- It left the Visual Studio `.gitignore` unchanged and needed a second prompt.
- It counted the brief's midterm date as ours.
- Hidden coupling: the first event publisher could fail a payment when a notification lookup failed. Our integration tests caught it.
- It wrote a guessed GitHub @-mention in a PR, which could notify a stranger.
- Agents built an Audit module that nothing called, so no money movement was audited until we wired it.

**Lesson.** The AI is fast and confident, and "done" from it means "written", not "works". Every accepted entry above was run, tested or deployed by us first.

**Person 3 (Beshoy Robert):** AI was most useful for tests of rare situations that I would not have written myself: simultaneous callbacks, a crash in the middle of a payment, and a rollback. One of these tests showed that our first in-memory wallet could charge the same payment twice. That led us to store the wallet in PostgreSQL. AI was weakest when it filled a gap with its own assumption. It recommended RabbitMQ when Person 4 had already built Redis. It assumed that every TopUpNet callback contains our reference. And it wanted to reject a payment whose total changed, when the customer should confirm the new total instead. Of my 16 reviewed prompt log entries, I fixed 4 answers and rejected 1. My lesson: a passing test with fakes does not prove the whole system works, and every AI assumption needs a check against the brief or a teammate.

TODO: one lesson from each of Person 1 and 2.

## 7. Change request evidence — TODO Person 2

- The change request from the brief (for example ElectroCo v2 or adding a new biller): what changed, which files were touched and the commit/PR links.
- Proof that only the integration module and configuration changed (hard case 8): `git diff --stat` for the change.

## 8. Who led what — Person 4

Roles rotated between phases as the brief requires. TODO: add the Phase 1 roles.

| Person | Name | Led in Phase 2 | Main folders |
|---|---|---|---|
| Person 1 | Madonna Gergis | Accounts, wallet and ledger, fraud checks (Chain of Responsibility), wallet concurrency (TDD) | `backend/src/accounts-wallet/` |
| Person 2 | Andrew Wael | Biller catalog and admin, ElectroCo/AquaCo/TopUpNet adapters (Adapter, Factory), mock billers, ElectroCo v2 change, reconciliation, normalization (TDD) | `backend/src/modules/billers/`, `backend/src/modules/reconciliation/`, `mocks/` |
| Person 3 | Beshoy Robert | Payment processing (State), fees and commissions (Strategy), idempotency (TDD), ADRs and quality analysis | `backend/src/modules/payments/`, `backend/src/modules/fees/`, `docs/adr/` |
| Person 4 | Ahmed Yasser | Events and Redis workers, notifications (Observer, retry TDD), audit, settings, Docker, CI/CD and deployment, integration of all modules, CLI | `backend/src/events/`, `notifications/`, `audit/`, `settings/`, `app.module.ts`, `.github/`, `scripts/`, `cli/` |

## 9. Limitations and future work — Person 3

**Kept in memory, so lost on a restart:** the notifications in the worker, and admin changes to the settings. Both need database tables.

**Known risks:**
- Redis pub/sub loses an event if its worker is down, so a customer can miss a message. The money is not affected. A transactional outbox would fix this.
- Wrong login attempts are not limited.
- Our TopUpNet callback contract is an assumption, because the brief does not define it.
- Reconciliation starts when staff upload a file, not on a nightly schedule. It assumes the file lists every payment of the day.
- The 100 payments per second target and the biller outage test were not measured.

**Deferred:** refunds of completed payments, the admin's daily totals and the NetCo batch file.
