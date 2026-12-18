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

## 1. Introduction and scope — TODO Person 3

- One paragraph on the problem: wallet, bill payment, simulated billers.
- What we committed to and what we deferred (refunds of completed payments, NetCo batch), with links to `docs/requirements.md`.

## 2. Architecture overview — TODO Person 3, Person 4

- Modular monolith diagram: modules, the shared PostgreSQL database and logical table ownership (from `docs/architecture.md` §4).
- ADR-001, ADR-002 and ADR-003: the final decision and one line on why (link `docs/adr/`).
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

**Person 2 (Biller Integration and Reconciliation).** Eight prompt-log entries, one per part: tables and normalization, adapters, factory, mocks and APIs, ElectroCo v2, reconciliation and admin billers. Each part had its own prompt, tests and commit.
- **Where it helped:** one part at a time kept the ElectroCo v2 change small and provable: 8 files, all in the biller module, its mock and configuration (section 7).
- **Where it was wrong:** it invented what the brief does not define: the biller request and response formats, the AquaCo error codes, the TopUpNet callback fields, the ElectroCo v2 signing and the settlement file format. These are documented as assumptions in `docs/biller-contracts.md`. It wrote tests and code together, so the test-first order was staged with separate commits and is not a real red-green cycle. Our branch was built on an older `main`, and merging it caused conflicts that broke CI until PR #14.
- **Lesson:** tell the AI to list what is missing before it writes code instead of filling the gaps, name the files it must not touch, and start every part from the latest `main`.

TODO: one lesson from each of Person 1 and Person 3 (Person 3's text is in `docs/report/person3-contribution.md`).

## 7. Change request evidence — Person 2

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

## 8. Who led what — Person 4

Roles rotated between phases as the brief requires. TODO: add the Phase 1 roles.

| Person | Name | Led in Phase 2 | Main folders |
|---|---|---|---|
| Person 1 | Madonna Gergis | Accounts, wallet and ledger, fraud checks (Chain of Responsibility), wallet concurrency (TDD) | `backend/src/accounts-wallet/` |
| Person 2 | Andrew Wael | Biller catalog and admin, ElectroCo/AquaCo/TopUpNet adapters (Adapter, Factory), mock billers, ElectroCo v2 change, reconciliation, normalization (TDD) | `backend/src/modules/billers/`, `backend/src/modules/reconciliation/`, `mocks/` |
| Person 3 | Beshoy Robert | Payment processing (State), fees and commissions (Strategy), idempotency (TDD), ADRs and quality analysis | `backend/src/modules/payments/`, `backend/src/modules/fees/`, `docs/adr/` |
| Person 4 | Ahmed Yasser | Events and Redis workers, notifications (Observer, retry TDD), audit, settings, Docker, CI/CD and deployment, integration of all modules, CLI | `backend/src/events/`, `notifications/`, `audit/`, `settings/`, `app.module.ts`, `.github/`, `scripts/`, `cli/` |

## 9. Limitations and future work — TODO Person 3

- What is still in memory or simulated, deferred features, and known risks (for example, Redis pub/sub loses events while a worker is down; the transactional outbox is not implemented).
