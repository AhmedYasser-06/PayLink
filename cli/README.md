# PayLink CLI

A tiny command-line client for the PayLink backend. It uses Node 24's built-in `fetch`, no frameworks. It is not part of the backend build or the Docker images.

## Run

Start the system first (`docker compose up --build` in the repo root), then:

```sh
cd cli
npm install
npx tsx src/index.ts health
```

## Commands

| Command | Calls |
|---|---|
| `health` | `GET /health` |
| `settings` | `GET /settings` |
| `set-setting <key> <value>` | `PUT /settings/:key` with body `{"value": "<value>"}` |
| `audit <entityId>` | `GET /audit?entityId=ID` |
| `notifications <recipientId>` | `GET /notifications?recipientId=ID` |

Examples:

```sh
npx tsx src/index.ts settings
npx tsx src/index.ts set-setting <key> 3.00      # use a key name from `settings`
npx tsx src/index.ts audit <entityId>            # e.g. a payment id or a setting key
npx tsx src/index.ts notifications <customerId>
```

`set-setting` always sends the value as a string (for example `"3.00"`), because PayLink never handles money as a JavaScript number.

## Environment

| Variable | Default | Meaning |
|---|---|---|
| `PAYLINK_URL` | `http://localhost:3000` | Backend base URL |
| `PAYLINK_ACTOR` | `admin` | Sent as the `x-actor-id` header; the audit log records it as the actor on `set-setting` |

Exit codes: `0` success, `1` HTTP error or backend unreachable, `2` bad usage.

Type-check: `npm run typecheck`.
