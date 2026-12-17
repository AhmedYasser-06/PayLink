# PayLink

Bill-payment and wallet backend: customers top up an EGP wallet and pay electricity, water, mobile and internet bills through simulated billers. It is a university Year Work project.

## Run it (two commands)

You need Git and Docker Desktop (with Docker Compose).

```sh
git clone https://github.com/AhmedYasser-06/PayLink.git && cd PayLink
docker compose up --build
```

Compose builds the images, starts PostgreSQL and Redis, waits for the database health check, then starts the app and the workers. Check that it is up:

```sh
curl http://localhost:3000/health
# {"status":"ok"}
```

- API: http://localhost:3000
- Swagger / OpenAPI docs: http://localhost:3000/api/docs

Stop it with `docker compose down`. Add `-v` to also delete the database volume (this deletes all data).

## Services

| Service | Port | What it does |
|---|---|---|
| `app` | 3000 | NestJS backend: REST API, Swagger, payments, wallet, fees, audit, settings |
| `db` | internal | PostgreSQL 17 |
| `redis` | internal | Message broker (Redis pub/sub) for domain events |
| `notifications-worker` | none | Sends simulated SMS, email and push on `payment.completed` / `payment.failed` |
| `reconciliation-worker` | none | Reacts to `settlement.file.received` and publishes `reconciliation.report.ready`. The comparison itself is a placeholder until Person 2 plugs in the real handler |
| mock billers | not yet in compose | Simulated ElectroCo, AquaCo and TopUpNet. Owned by Person 2 |

When `REDIS_URL` is set, events go through Redis; when it is unset (for example in unit tests), they use an in-process event bus. Under compose the app sets `NOTIFICATIONS_SUBSCRIBE=false`, so only the worker sends notifications; because notifications are kept in the worker's memory, `GET /notifications` on the API returns `[]` there until notifications are stored in the database.

Other endpoints: `GET /settings`, `PUT /settings/:key` (body `{"value": ...}`, header `x-actor-id`), `GET /audit?entityId=ID`, `GET /notifications?recipientId=ID`. See [docs/settings-and-audit.md](docs/settings-and-audit.md).

## Stack

| Part | Choice |
|---|---|
| Runtime | Node.js 24 |
| Framework | NestJS 12 (TypeScript 6) |
| Database | PostgreSQL 17 |
| Broker | Redis |
| Tests | Jest 30 (ts-jest) |
| Lint | oxlint (type-aware) |
| Containers | Docker, Docker Compose |
| CI/CD | GitHub Actions: lint, build, test with coverage, image build; on `main`, deploy to the local stack (self-hosted runner) with a health check |

Money is never stored or calculated as a JavaScript `number`. It uses PostgreSQL `NUMERIC` in the database and decimal strings such as `"352.50"` in code.

## Develop and test without Docker

```sh
cd backend
npm ci
npm run lint
npm run build
npm test                      # unit tests
npm run test:cov              # coverage report in backend/coverage/ (fails below 70% lines on domain logic)
npm start                     # runs dist/main.js on port 3000
```

## CLI

`cli/` is a small TypeScript client for health, settings, audit and notifications. See [cli/README.md](cli/README.md).

```sh
cd cli && npm install && npx tsx src/index.ts health
```

## Project structure

```
PayLink/
├── backend/                 NestJS app (Dockerfile, package.json)
│   └── src/
│       ├── accounts-wallet/ Accounts, wallet ledger, fraud checks (Person 1)
│       ├── events/          Domain events and the event bus (in-process or Redis)
│       ├── notifications/   Templates, SMS/email/push delivery, retries
│       ├── audit/           Append-only audit log
│       ├── settings/        Business-rule settings editable at runtime
│       └── main.ts, app.module.ts, health.controller.ts
├── cli/                     Command-line client (not part of the Docker build)
├── docs/                    Requirements, architecture, design diagrams, reports
├── .github/workflows/       CI/CD pipeline
└── docker-compose.yml       Full local stack
```

Payment processing, fees, biller integration and reconciliation modules are added by their owners (see the team table).

## Team

Names come from the prompt log and are not yet confirmed by each member (verify).

| Person | Name | Area |
|---|---|---|
| Person 1 | Madonna Gergis (verify) | Accounts, Wallet & Fraud |
| Person 2 | Andrew Wael (verify) | Biller Integration & Reconciliation |
| Person 3 | Beshoy Robert (verify) | Payment Processing, Fees & Architecture |
| Person 4 | Ahmed Yasser (verify) | Notifications, DevOps & Architecture Evolution |

## Docs

- [Requirements](docs/requirements.md)
- [Architecture](docs/architecture.md)
- [Design diagrams (PlantUML)](docs/design/)
- [CI/CD, deployment and rollback](docs/deployment.md)
- [Settings and audit](docs/settings-and-audit.md)
- [ADR-002 module communication (draft)](docs/adr/ADR-002-module-communication.md)
- [Observer pattern](docs/patterns/observer.md)
- [Deployment comparison](docs/deployment-comparison.md)
- [Final report outline](docs/final-report-outline.md)
- [Demo script](docs/demo-script.md)
- [Prompt log](docs/prompt-log.md)
- [Phase 1 report (PDF)](docs/PayLink-Phase1-Report.pdf)

## Workflow

Nobody pushes to `main` directly. Every change goes through a branch and a pull request, and CI must pass before merging.
