# Settings and Audit (Person 4)

Two global Nest modules, both in-memory like the rest of the domain code:

- `backend/src/settings/` - `SettingsService` holds every business-rule value (FR-24). Values come from `backend/config/business-rules.json` at startup. Admins change them at runtime with `PUT /settings/:key`, with no redeploy.
- `backend/src/audit/` - `AuditService` is an append-only log of who did what, when and why (FR-25). There is no update or delete API, and records are frozen.

Both modules are `@Global()`, so any provider can inject them without importing the module.

## HTTP

| Method | Path | Notes |
|---|---|---|
| GET | `/settings` | All settings as JSON |
| PUT | `/settings/:key` | Body `{"value": ...}`. Actor comes from the `x-actor-id` header (default `admin`). Returns 400 for an unknown key, the wrong type or shape, a malformed or negative decimal, or a rate above 1. Every change writes a `settings.updated` audit record whose reason holds the old and new value. |
| GET | `/audit?entityId=ID` | Audit records for one entity. `?actor=ID` filters by actor. With no filter, all records are returned. |

## Keys

Money is a decimal string with at most 2 places. A rate is a fraction as a string (`"0.015"` = 1.5%). Durations are in seconds.

| Key | Default | Used by |
|---|---|---|
| `dailyLimitBasic` | `"5000.00"` | fraud / payment checks |
| `dailyLimitVerified` | `"30000.00"` | fraud / payment checks |
| `singlePaymentMin` | `"5.00"` | payment checks |
| `singlePaymentMax` | `"10000.00"` | payment checks |
| `electricityFee` | `"2.50"` | fees (fixed) |
| `waterFee` | `"2.50"` | fees (fixed) |
| `mobileTopUpFeeRate` | `"0.015"` | fees (percentage) |
| `mobileTopUpFeeMin` | `"1.00"` | fees (percentage minimum) |
| `internetFeeTierThreshold` | `"200.00"` | fees (tiered) |
| `internetFeeUpToThreshold` | `"2.00"` | fees: amount <= threshold |
| `internetFeeAboveThreshold` | `"4.00"` | fees: amount > threshold |
| `promotion` | `{billerId:null,start:null,end:null}` | fees: fee 0 for `billerId` while start <= now <= end (ISO dates) |
| `agentCommissionRate` | `"0.40"` | wallet: agent commission = 40% of fee |
| `velocityMaxPayments` | `5` | fraud: more than this many payments... |
| `velocityWindowSeconds` | `60` | ...within this window... |
| `velocityBlockSeconds` | `600` | ...blocks the account for this long |
| `billerTimeoutSeconds` | `10` | biller integration |
| `unknownRequeryDelaysSeconds` | `[60, 300, 900]` | payments: re-query an Unknown result after 1, 5 and 15 min |
| `notificationMaxRetries` | `3` | notifications |

## How other modules should use them

Inject `SettingsService` and read the setting **at the moment you use it**. Never copy a value into a field in the constructor, or an admin change will not take effect until restart.

```ts
constructor(private readonly settings: SettingsService, private readonly audit: AuditService) {}

const fee = this.settings.get('electricityFee'); // "2.50", typed as string
const limit = account.verificationLevel === 'verified'
  ? this.settings.get('dailyLimitVerified')
  : this.settings.get('dailyLimitBasic');
```

Every money movement (hold, capture, release, refund, top-up, commission) must write exactly one audit record next to its ledger entry. FR-25 requires 100% coverage:

```ts
this.audit.record({
  actor: customerId,              // who: customer, agent, admin or 'system'
  action: 'payment.captured',     // what: <entity>.<verb>
  entityType: 'payment',
  entityId: paymentId,            // query later with GET /audit?entityId=
  reason: `captured 352.50 EGP from wal-3 for biller elec-1`, // why, with amounts as decimal strings
});
```

Suggested actions: `wallet.top-up`, `wallet.commission`, `payment.hold`, `payment.captured`, `payment.released`, `payment.refunded`, plus admin actions such as `settings.updated` (written by SettingsService itself) and `biller.updated`.

Person 1's `accounts-wallet` code does not call these services yet. Wiring them in is a follow-up for the module owners.

## Notes

- The config file is resolved as `<__dirname>/../../config/business-rules.json`. That points to `backend/config` from both `src/settings` (ts-jest) and `dist/settings` (node). The Docker runtime image copies `config/` next to `dist/`.
- Runtime changes live in memory. A restart reloads the file. Edit the JSON file to change a default permanently.
