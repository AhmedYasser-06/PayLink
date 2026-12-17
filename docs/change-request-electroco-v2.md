# Change request: ElectroCo API v2

ElectroCo renamed its fields, moved amounts from pounds to piasters and now
requires every request to be signed.

## Files changed

| File | Change |
|---|---|
| `billers/infrastructure/electroco.adapter.ts` | v2 paths and fields, piasters, HMAC-SHA256 signature |
| `billers/domain/biller-response.ts` | `normalizeElectroCo` reads the v2 fields |
| `billers/domain/biller-response.spec.ts`, `billers/infrastructure/biller-adapters.spec.ts` | v2 tests |
| `mocks/biller-mock.js` | ElectroCo mock speaks v2 and checks the signature |
| `docker-compose.yml` | `ELECTROCO_SECRET` for the app and the mock |
| `docs/biller-contracts.md` | v2 contract (our assumption) |

## Not changed

Payments, accounts and wallet, fees, notifications, audit and settings, and the
AquaCo and TopUpNet adapters. Payments still works in pounds through
`BillerPort`; only the ElectroCo adapter converts to piasters.

Check with `git diff --name-only main...HEAD` on the change request branch.
