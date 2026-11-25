# PayLink

Bill-payment and wallet backend. Year Work project, Phase 1: requirements, design and DevOps foundation.

## Stack

| Part | Choice |
|---|---|
| Runtime | Node.js 24 |
| Framework | NestJS 12 (TypeScript 6) |
| Database | PostgreSQL 17 |
| Tests | Jest 30 (ts-jest) |
| Lint | oxlint (type-aware) |
| Containers | Docker, Docker Compose |
| CI | GitHub Actions: lint, build, test and Docker build on every push and pull request |

Money is never stored or calculated as a JavaScript `number`. It uses PostgreSQL `NUMERIC` in the database and a decimal type in code.

## Run it

You need Docker Desktop.

```sh
docker compose up
```

This starts PostgreSQL first, then the app once the database is healthy. Check that the app is up:

```sh
curl http://localhost:3000/health
# {"status":"ok"}
```

Stop it with `docker compose down`. Add `-v` to also delete the database volume.

## Develop without Docker

```sh
cd backend
npm ci
npm run lint
npm run build
npm test
```

## Docs

- [Requirements](docs/requirements.md)
- [Architecture](docs/architecture.md)
- [Design diagrams (PlantUML)](docs/design/)
- [Prompt log](docs/prompt-log.md)
- [Phase 1 report (PDF)](docs/PayLink-Phase1-Report.pdf)

## Workflow

Nobody pushes to `main` directly. Every change goes through a branch and a pull request, and CI must pass before merging.
