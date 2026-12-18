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

## 4. AI refactoring record

**First version (Person 2, Claude).** The adapters and the factory were written with Claude, as the commit messages say (`b03a35c`, `97db85a`). Person 2's prompt was not saved, so it is not quoted here.

**Review and refactoring (Person 3, Claude Code, 2026-12-18).** The prompt asked the AI to review this pattern and improve it only where there is a real problem. The full prompt is in [task-16-adapter-and-factory.md](prompts/task-16-adapter-and-factory.md).

**What the AI answered.** The adapters were sound: each one turns its biller's protocol into one `BillerResponse`, and an unclear answer becomes `NO_RESPONSE`, never a refusal. It found one real problem: `billers.module.ts` created three separate factories, one for payments, one for the bill inquiry and one for the admin API, and each read the configuration again. It changed this to one shared factory. It kept the default URLs, because Docker Compose depends on them.

Code before:

```ts
function createFactory(): BillerAdapterFactory {
  return new BillerAdapterFactory({ /* the three URLs */ });
}
// called in three places: new BillerRouter(createFactory(), ...),
// new CatalogService(..., createFactory()) and (key) => createFactory().has(key)
```

Code after:

```ts
let factory: BillerAdapterFactory | undefined;
function sharedFactory(): BillerAdapterFactory {
  return (factory ??= new BillerAdapterFactory({ /* the three URLs */ }));
}
```

**Person 3's critique.** The most important decision in the AI's design was right: an unclear answer becomes `NO_RESPONSE`, never a refusal, because a refusal returns the customer's money. The review found only one small problem, the three factories. It left two risks. First, the default URLs stay in the code: if the configuration is missing in production, the app quietly calls the Docker Compose names instead of failing at start. Second, the factory map is fixed in the code, so a biller with a new protocol still needs a new adapter and a deploy. That is acceptable for hard case 8, but it is not configuration only. Also, the biller formats and the ElectroCo v2 signature are our own assumptions, because the brief does not give a contract.

## 5. Pattern to folder table
| Pattern | Folders |
|---|---|
| Adapter | `backend/src/modules/billers/infrastructure/` |
| Factory | `backend/src/modules/billers/infrastructure/biller-adapter.factory.ts` |
