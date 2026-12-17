# Reconciliation

1. Staff upload a settlement file: `POST /reconciliation/settlements`.
2. The application saves it and publishes `settlement.file.received` on the broker.
3. The reconciliation worker compares it with the payments and saves a report,
   then publishes `reconciliation.report.ready`.
4. The application settles Unknown payments. Only it moves money.

| Situation | Action |
|---|---|
| Unknown, in the file, same amount | Completed |
| Unknown, sent that day, not in the file | Failed, then Refunded |
| Failed or Refunded, in the file | Flagged only |
| Completed, not in the file | Flagged only |
| Different amount, duplicate line, unknown reference | Flagged only |

Assumptions: the file covers one whole day in Cairo time and is the biller's
complete list. The format is `payment_reference,biller_reference,amount`.

Limits: files are started by upload, not by a nightly schedule. If the
`report.ready` event is lost, pending payments are settled after the next report.
