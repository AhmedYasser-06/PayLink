# Adapter and Factory patterns (Biller Integration)

## 1. The problem
Every biller speaks a different language: ElectroCo uses JSON and answers at once,
AquaCo uses XML with its own error codes, TopUpNet replies "accepted" and calls back
later. Payments must not know any of this, and a new biller must not change Payments
(hard case 8, modifiability target).

## 2. Code before (illustration, not committed code)
Without the patterns, `PaymentService` would hold one branch per biller:

```ts
if (biller === 'electroco') { /* JSON call, piasters, signature */ }
else if (biller === 'aquaco') { /* build XML, read <Code> */ }
else if (biller === 'topupnet') { /* post, wait for callback */ }
```

Every new biller or API change would edit the payment code.

## 3. Final code
| Role | File |
|---|---|
| Target interface (what Payments uses) | `backend/src/modules/payments/application/payment-ports.ts` (`BillerPort`) |
| Adapter interface | `backend/src/modules/billers/application/biller-adapter.ts` |
| Adapters | `backend/src/modules/billers/infrastructure/{electroco,aquaco,topupnet}.adapter.ts` |
| Common answer type | `backend/src/modules/billers/domain/biller-response.ts` |
| Factory | `backend/src/modules/billers/infrastructure/biller-adapter.factory.ts` |
| Router (picks the adapter per payment) | `backend/src/modules/billers/infrastructure/biller-router.ts` |
| Mocks and config | `mocks/`, `docker-compose.yml` |

- **Adapter**: each class turns the biller's protocol into one `BillerResponse`
  (paid, refused, unknown). An unclear answer is never a refusal, because a refusal
  releases the customer's money.
- **Factory**: `BillerAdapterFactory.create(adapterKey)` returns the right adapter from
  the `adapter_key` stored in the `billers` table. `has(key)` lets the admin API refuse
  a biller whose adapter does not exist.

Adding a biller = one adapter class + one line in the factory map + database rows
(or the admin API). The ElectroCo v2 change touched only the ElectroCo adapter, its mock and
configuration (see `docs/change-request-electroco-v2.md`).

## 4. AI refactoring record (fill in with YOUR real prompt and answer)
- **Prompt I used:** (paste it here, with role, context, constraints, output format)
- **What the AI answered:** (2 to 3 lines)
- **My critique:** (what was wrong, unnecessary or risky). Points you can check in the code and keep if true:
  - the factory map is hard-coded, so a new biller still needs a code change and a deploy;
  - default URLs (`http://electroco:4000`) are in `billers.module.ts`; they should only come from configuration;
  - the biller formats and v2 signing rule are assumptions, not an instructor contract;
  - mapping "unclear" to Unknown, not Failed, was the key safety decision.
- **Verdict:** (accepted / fixed / rejected, and why)

## 5. Pattern to folder table
| Pattern | Folders |
|---|---|
| Adapter | `backend/src/modules/billers/infrastructure/` |
| Factory | `backend/src/modules/billers/infrastructure/biller-adapter.factory.ts` |
