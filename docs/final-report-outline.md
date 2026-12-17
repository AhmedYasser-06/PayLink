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
| Chain of Responsibility | Fraud checks (blocked, limits, velocity) run in a fixed order with clear rejection reasons | `backend/src/accounts-wallet/payment-checks.ts` | Person 1 | Implemented |
| Adapter | Billers speak REST/JSON, XML and callbacks | TODO `backend/src/<biller-integration>/` | Person 2 | TODO |
| Factory | Pick the right biller adapter without branching in payments | TODO `backend/src/<biller-integration>/` | Person 2 | TODO |
| Strategy | Fixed, percentage and tiered fees plus the promotion override | TODO `backend/src/<fees>/` | Person 3 | TODO |
| State | Payment lifecycle allows only legal transitions | TODO `backend/src/<payments>/` | Person 3 | TODO |
| Observer | Notifications react to payment events without coupling to payment code | `backend/src/events/`, `backend/src/notifications/` | Person 4 | Implemented (`InProcessEventBus` / `RedisEventBus`, `NotificationService`) |

For each pattern, half a page: the problem, the code before, the AI prompt and answer, our critique and the final code (as the brief requires).

## 4. Tests and coverage results — TODO Person 1

- Test counts per module and the CI coverage report (target 70%+ line coverage on domain logic). TODO: paste numbers from the `main` CI run, with its link.
- The eight hard cases from `docs/architecture.md` §11: one row each with the test name and pass/fail.
- TDD evidence: commit links showing test-first commits for at least three features (Person 1 already has `wallet-concurrency.spec.ts` before its implementation on `person1-phase2`).

## 5. CI/CD pipeline and deployment — TODO Person 4

- Pipeline stages: lint, build, test with coverage, Docker image build; on `main`, deploy with Docker Compose on the self-hosted runner, then a health check on `/health`.
- Rollback procedure: redeploy the previous image tag; never roll back financial data.
- Screenshot of a green run and of the deploy job's health check.
- Summary of `docs/deployment-comparison.md` (local vs single VM vs managed containers) and our recommendation.

## 6. Lessons about AI — TODO Person 4 compiles, everyone adds one lesson

Numbers from `docs/prompt-log.md` as of 2026-12-17 (TODO: recount before submission, since Phase 2 entries are still being added):

| Measure | Phase 1 | Phase 2 | Total |
|---|---|---|---|
| Logged AI interactions | 9 | 6 | 15 |
| Accepted (as is or with validation pending) | 6 | 4 | 10 |
| Fixed (needed correction or a follow-up prompt) | 3 | 2 | 5 |
| Rejected | 0 | 0 | 0 |

Tools used so far: Gemini 6, Claude Code 4, ChatGPT 3, Claude (chat) 2.

- TODO: what AI did well (drafts, reviews, boilerplate) and where it was wrong (for example the Visual Studio `.gitignore` left unchanged, and diagrams that could not be rendered).
- TODO: discuss honestly why there are zero rejections: were we too lenient, or did we fix answers instead of rejecting them?

## 7. Change request evidence — TODO Person 2

- The change request from the brief (for example ElectroCo v2 or adding a new biller): what changed, which files were touched and the commit/PR links.
- Proof that only the integration module and configuration changed (hard case 8): `git diff --stat` for the change.

## 8. Who led what — TODO Person 4

| Person | Name (verify) | Led | Main folders |
|---|---|---|---|
| Person 1 | Madonna Gergis | Accounts, Wallet & Fraud | `backend/src/accounts-wallet/` |
| Person 2 | Andrew Wael | Biller Integration & Reconciliation, mock billers | TODO |
| Person 3 | Beshoy Robert | Payment Processing, Fees & Architecture | TODO |
| Person 4 | Ahmed Yasser | Notifications, Audit, Settings, DevOps & Architecture Evolution | `backend/src/notifications/`, `events/`, `audit/`, `settings/`, `.github/`, `cli/` |

## 9. Limitations and future work — TODO Person 3

- What is still in memory or simulated, deferred features, and known risks (for example, Redis pub/sub loses events while a worker is down; the transactional outbox is not implemented).
