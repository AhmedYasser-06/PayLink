# PayLink — Demo Video Script (8 minutes)

Each person records their own segment as a screen recording with voice; Person 4 joins the clips. Rehearse once on a clean `docker compose up --build` before recording. Every call below was run against the full stack on 2026-12-18 and works. Use Swagger at http://localhost:3000/api/docs: click **Authorize** and paste the token from login.

## Before recording

- [ ] `docker compose down -v && docker compose up --build`, so you start from an empty database.
- [ ] `cli/` installed (`cd cli && npm install`).
- [ ] Admin login (created on startup by compose): `admin@paylink.local` / `local-admin-passcode`.
- [ ] Service ids (seeded): ElectroCo `20000000-0000-4000-8000-000000000001`, AquaCo `20000000-0000-4000-8000-000000000002`, TopUpNet `20000000-0000-4000-8000-000000000003`.
- [ ] A small commit ready to merge to `main` for the pipeline segment (for example a README typo fix).
- [ ] Terminal font enlarged; notifications and personal tabs closed.

## Timeline

| Time | Segment | Who records | What is on screen |
|---|---|---|---|
| 0:00–0:40 | 1. Intro and architecture | Person 3 (Beshoy Robert, verify) | Architecture diagram from the report |
| 0:40–1:40 | 2. Start the system | Person 4 (Ahmed Yasser, verify) | Terminal, Swagger |
| 1:40–3:40 | 3. Pay a bill through a mock biller | Person 1 (Madonna Gergis, verify) + Person 3 | Swagger or curl, CLI |
| 3:40–5:30 | 4. Failed payment, refund and SMS | Person 2 (Andrew Wael, verify) + Person 4 | Swagger, CLI |
| 5:30–7:30 | 5. Pipeline deploys, health check | Person 4 | GitHub Actions, terminal |
| 7:30–8:00 | 6. Wrap-up | Person 1 | Team table from the README |

## 1. Intro and architecture (0:00–0:40) — Person 3

Say: "PayLink lets customers top up a wallet and pay bills to simulated billers. It is a NestJS modular monolith with PostgreSQL. Notifications and reconciliation run as event-driven workers over Redis." Point at the modules and the broker on the diagram.

## 2. Start the system (0:40–1:40) — Person 4

1. Show the two commands from the README: `git clone ...` and `docker compose up --build`.
2. `docker compose ps`: point out `app`, `db`, `redis`, `notifications-worker`, `reconciliation-worker` and the mock billers `electroco`, `aquaco`, `topupnet`.
3. `npx tsx src/index.ts health` in `cli/`, which prints `{"status":"ok"}`.
4. Open http://localhost:3000/api/docs and scroll the endpoint list briefly.

## 3. Pay a bill through a mock biller (1:40–3:40) — Person 1, then Person 3

1. Person 1: `POST /accounts` with `{"fullName":"Sara Demo","phoneNumber":"+201012345678","email":"sara@demo.local","passcode":"a long passcode"}`, then `POST /accounts/login` with the email and passcode. Copy the `id` and the `token`; Authorize with the token.
2. Person 1: `POST /wallet/top-ups` with `{"amount":"500.00","cardLast4":"4242"}`, then `GET /wallet`: available `500.00`, held `0.00`, one `TOP_UP` entry.
3. Person 3: `POST /services/20000000-0000-4000-8000-000000000001/inquiry` with `{"inputs":{"meterNumber":"123"}}`: amount `350.00`, fee `2.50`, total `352.50`, and the `billerId`.
4. Person 3: `POST /payments` with header `Idempotency-Key: demo-1` and `{"beneficiaryAccountId":"<id>","billerId":"<billerId>","serviceId":"20000000-0000-4000-8000-000000000001","billInputs":{"meterNumber":"123"},"amount":"350.00","confirmedTotal":"352.50"}`: status `Completed`. ElectroCo here is the v2 API (piasters, signed requests).
5. Send the same request again with the same key: same `reference`. `GET /wallet` shows `147.50`, charged once (hard case 1).
6. Log in as admin, Authorize with that token, `GET /audit/records`: the top-up, the hold, the capture and the fee income, each with who, when and why.
7. `docker compose logs notifications-worker`: the SMS, email and push "...to ElectroCo is complete. Amount 350.00 EGP + fee 2.50 EGP = 352.50 EGP."

## 4. Failed payment, refund and SMS (3:40–5:30) — Person 2, then Person 4

1. Person 2: switch the AquaCo mock to refuse: `curl -X POST localhost:4002/control -H "content-type: application/json" -d '{"mode":"refuse"}'`.
2. Person 2: inquiry on AquaCo `20000000-0000-4000-8000-000000000002` with `{"inputs":{"customerNumber":"555"}}`, then `POST /payments` with a new key: status `Refunded`, `failureReason` "The amount is higher than the bill".
3. `GET /wallet`: a `HOLD` then a `RELEASE` of the same amount; available is back where it was (hard case 3). Switch the mock back with `{"mode":"ok"}`.
4. Person 4: `docker compose logs notifications-worker` shows the failure SMS with the reason.
5. Person 4 (30 s): the simulated SMS provider has no live off switch, so show hard case 5 as its test: `cd backend && npm test -- notification-retry` (1 + 3 attempts, then `undelivered`, payment still completes).

## 5. Pipeline deploys, health check (5:30–7:30) — Person 4

1. Merge the prepared PR to `main` on GitHub.
2. Open the Actions run and walk through the jobs: lint, build, test with the coverage summary (point at the domain-logic percentage), image build.
3. Open the deploy job on the self-hosted runner: `docker compose up` with the new images, then the health check step passing on `/health`.
4. In a terminal: `npx tsx src/index.ts health` against the deployed stack.
5. Say the rollback in one sentence: "If the health check fails, we redeploy the previous image tag. The steps are in our pipeline documentation." (docs/deployment.md, section 5)

## 6. Wrap-up (7:30–8:00) — Person 1

Show the team table: who led which module. Mention the coverage number and that all eight hard cases have automated tests (true: one test per hard case, see the report's test table).

## Recording notes

- Keep each clip within its time; total must not exceed 8:00.
- Record at 1080p; no real names, emails or phone numbers on screen except the team table.
- Person 4 joins the clips in order and checks the final length.
