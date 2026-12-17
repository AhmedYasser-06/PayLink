# PayLink — Demo Video Script (8 minutes)

Each person records their own segment as a screen recording with voice; Person 4 joins the clips. Rehearse once on a clean `docker compose up --build` before recording. Payment, wallet and biller endpoint paths are taken from Swagger at http://localhost:3000/api/docs once Persons 1–3 merge them (TODO: fill in the exact paths below).

## Before recording

- [ ] `docker compose down -v && docker compose up --build`, so you start from an empty database.
- [ ] `cli/` installed (`cd cli && npm install`).
- [ ] A test customer with a known id, for example `cust-demo`; write its id here: TODO.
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
2. `docker compose ps`: point out `app`, `db`, `redis`, `notifications-worker`, `reconciliation-worker` (and the mock billers, once Person 2 adds them to compose).
3. `npx tsx src/index.ts health` in `cli/`, which prints `{"status":"ok"}`.
4. Open http://localhost:3000/api/docs and scroll the endpoint list briefly.

## 3. Pay a bill through a mock biller (1:40–3:40) — Person 1, then Person 3

1. Person 1: top up the customer's wallet (TODO: endpoint), for example `"500.00"` EGP, then show the balance.
2. Person 3: run a bill inquiry on ElectroCo (TODO: endpoint) and show the amount due.
3. Person 3: pay the bill (TODO: endpoint) with an idempotency key. Show the status `Completed`, the fee `2.50` and the new balance.
4. Send the same request again with the same key and show that the result is the same and there is no second charge (hard case 1).
5. `npx tsx src/index.ts audit <paymentId>`: show the audit records with who, when and why.
6. `npx tsx src/index.ts notifications cust-demo`: show the SMS, email and push with status `sent`.

## 4. Failed payment, refund and SMS (3:40–5:30) — Person 2, then Person 4

1. Person 2: pay an AquaCo bill that the mock biller refuses (TODO: the account number that triggers refusal in the mock).
2. Show the payment history: `Failed`, then `Refunded`, and the balance back to its value before the payment (hard case 3).
3. Person 4: `npx tsx src/index.ts notifications cust-demo` shows the failure SMS with the refusal reason.
4. Person 4 (if time allows, 30 s): stop the SMS provider or switch it to failing (TODO: how, after the notifications module is merged), pay again, and show that the payment still completes while the SMS shows `attempts: 3` and `undelivered` (hard case 5).

## 5. Pipeline deploys, health check (5:30–7:30) — Person 4

1. Merge the prepared PR to `main` on GitHub.
2. Open the Actions run and walk through the jobs: lint, build, test with the coverage summary (point at the domain-logic percentage), image build.
3. Open the deploy job on the self-hosted runner: `docker compose up` with the new images, then the health check step passing on `/health`.
4. In a terminal: `npx tsx src/index.ts health` against the deployed stack.
5. Say the rollback in one sentence: "If the health check fails, we redeploy the previous image tag. The steps are in our pipeline documentation." (docs/deployment.md, section 5)

## 6. Wrap-up (7:30–8:00) — Person 1

Show the team table: who led which module. Mention the coverage number and that all eight hard cases have automated tests (TODO: only say this if it is true at recording time).

## Recording notes

- Keep each clip within its time; total must not exceed 8:00.
- Record at 1080p; no real names, emails or phone numbers on screen except the team table.
- Person 4 joins the clips in order and checks the final length.
