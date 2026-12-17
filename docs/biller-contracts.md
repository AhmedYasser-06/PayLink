# Mock biller contracts

The student brief describes the billers only briefly. These details are our own
assumption; replace them if the instructors give official contracts.
Amounts are strings in EGP with two decimals.

| Biller | Call | Request | Answer |
|---|---|---|---|
| AquaCo | `POST /soap` | `<GetBillRequest><CustomerNo>` | `<Result><AmountDue>` |
| AquaCo | `POST /soap` | `<PayBillRequest><Ref><CustomerNo><Value>` | `<Result><Code><Receipt>` |
| AquaCo | `POST /soap` | `<QueryRequest><Ref>` | `<Result><Code><Receipt>` |
| TopUpNet | `POST /topups` | `reference, phoneNumber, amount` | `{"status":"accepted","requestId":"..."}` |
| TopUpNet | `GET /topups/{reference}` | - | `status` is `success`, `failed` or `pending` |
| TopUpNet | callback to PayLink | `reference, requestId, status, reason` | 200 |

AquaCo codes: `00` paid, `14` unknown customer, `51` amount above the bill,
`99` pending or not found.

## ElectroCo API v2

Every request carries `X-Signature`: HMAC-SHA256 (hex) of
`METHOD\npath\nbody` with the shared secret. Amounts are whole piasters.

| Call | Request | Answer |
|---|---|---|
| `GET /v2/bills/{meterNumber}` | - | `{"due_piasters":35000}` |
| `POST /v2/payments` | `payment_ref, meter_id, amount_piasters` | `{"result":"SUCCESS","txn_id":"..."}` or `{"result":"DECLINED","message":"..."}` |
| `GET /v2/payments/{reference}` | - | as above; 404 if not found |
