# PayLink — CI/CD, Deployment and Rollback

Owner: Person 4 (DevOps). Files: `.github/workflows/ci.yml`, `scripts/deploy.sh`, `scripts/rollback.sh`, `scripts/healthcheck.sh`, `docker-compose.yml`.

## 1. How the pipeline works

`.github/workflows/ci.yml` has two jobs.

**`build-lint-test`** runs on every push and every pull request, on a GitHub-hosted Ubuntu runner:

1. `npm ci` in `backend/`
2. `npm run lint` (oxlint, type-aware)
3. `npm run build` (TypeScript compile)
4. `npm run test:cov` — Jest with coverage. The job fails if line coverage of domain logic is below **70%** (`coverageThreshold` in `backend/package.json`). "Domain logic" means `src/**/*.ts` except `*.module.ts`, `*.controller.ts`, `*.spec.ts`, `main.ts` and `workers/**`.
5. Coverage summary (lines, statements, functions, branches) is written to the run's summary page, and the full `backend/coverage/` folder (HTML report under `lcov-report/`) is uploaded as the `coverage` artifact.
6. `docker compose build` builds every image in `docker-compose.yml`.

**`deploy`** runs only on a push to `main`, only after `build-lint-test` passed, on a **self-hosted runner** (a team laptop). It checks out the code and runs `scripts/deploy.sh`.

Run the same checks locally from `backend/`: `npm run lint && npm run build && npm run test:cov`.

## 2. Registering a self-hosted runner on a team laptop

Prerequisites on the laptop: Docker Desktop (or Docker Engine) with Compose v2 running, `git`, `bash` and `curl` (Git Bash on Windows), and port 3000 free.

1. On GitHub: repository **Settings → Actions → Runners → New self-hosted runner**. Pick the laptop's OS and architecture.
2. Run the download and `config` commands GitHub shows, in a folder outside the repo (for example `~/actions-runner`). Accept the default labels (`self-hosted`, OS, arch). The token on that page expires after one hour.
3. Start it: `./run.sh` (Linux/macOS) or `run.cmd` (Windows). To keep it running after reboot, install it as a service: `sudo ./svc.sh install && sudo ./svc.sh start` (Linux/macOS) or answer "yes" to the service prompt during `config.cmd` (Windows).
4. The user that runs the runner must be able to use Docker (Linux: add it to the `docker` group).
5. Check that the runner shows **Idle** on the Runners page. The next push to `main` will deploy on it.

On Windows the deploy step uses `shell: bash`, so Git Bash must be on `PATH`. `.gitattributes` forces LF line endings for `*.sh`, so the scripts run even with `core.autocrlf=true`.

To remove the runner: stop it, then run `./config.sh remove --token <token>` (`config.cmd remove` on Windows) with a token from the same Runners page.

## 3. Health check

- Endpoint: `GET http://localhost:3000/health` returns `{"status":"ok"}`.
- `scripts/healthcheck.sh` polls it every 2 s for up to 60 s and succeeds only when the body contains `"status":"ok"`. Override the URL with `HEALTH_URL=...`.
- The `app` image also has a Docker `HEALTHCHECK` on the same endpoint, so `docker compose ps` shows `healthy`/`unhealthy`.
- API docs: Swagger UI at `http://localhost:3000/api/docs`, raw OpenAPI JSON at `http://localhost:3000/api/docs-json`.

## 4. Deploy

`scripts/deploy.sh` (run from anywhere; it changes to the repo root):

1. For every running container whose image is one of ours (`paylink-*`, for example `paylink-app:latest`), tags the image it is **actually running** as `<name>:previous`.
2. `docker compose up -d --build` builds and starts the full stack.
3. Runs the health check (60 s).
4. If the health check fails, runs `scripts/rollback.sh` and exits 1, so the GitHub job is red.

Manual deploy on the laptop: `bash scripts/deploy.sh`.

## 5. Rollback

### Automatic

A failed health check after deploy triggers `scripts/rollback.sh` with no action needed. Check the failed `deploy` job log: it shows `deploy failed health check, rolling back` and then either `rollback ok` or `rollback failed too`.

On the very first deploy there is no `:previous` image, so rollback stops with `no paylink-app:previous image to roll back to`. Fix forward (push a fix to `main`) or use the manual steps below.

### Manual (step by step)

Run from the repo root on the deploy laptop.

1. See what is running and which images exist:
   ```bash
   docker compose ps
   docker images paylink-app
   ```
2. Roll back with the script (retags every `paylink-*` image, for example `paylink-app` and the `paylink-notifications-worker` / `paylink-reconciliation-worker` images, from `:previous`, restarts without building, then health-checks):
   ```bash
   bash scripts/rollback.sh
   ```
3. If the script is not usable, do the same by hand:
   ```bash
   docker tag paylink-app:previous paylink-app:latest
   # repeat for each worker image listed by: docker compose config --images
   docker compose up -d --no-build
   curl -fs http://localhost:3000/health   # expect {"status":"ok"}
   ```
4. If there is no `:previous` image, roll back the code instead and redeploy an older commit:
   ```bash
   git log --oneline -5
   git checkout <last-good-commit>
   docker compose up -d --build
   bash scripts/healthcheck.sh
   git checkout main
   ```
   Then revert the bad commit on `main` through a pull request (`git revert <bad-commit>`) so the next automatic deploy does not bring it back.
5. Look at the logs of the failed version: `docker compose logs app --tail 100`.

Rollback only swaps application images. It does not touch the `db-data` volume, so database data is kept. A release that changed the database in a way the old version cannot read needs a manual fix; there are no database migrations in the deploy yet.
