# PayLink Design Pack

All diagrams are PlantUML source files. They were generated from prompts and then corrected by the team (see `docs/prompt-log.md`). They were updated on 2026-12-17 to match the merged Phase 2 code. The Phase 1 report keeps the original versions.

Green parts of the ERD have migrations: Accounts and Wallet, Payment Processing, and Fees. Green parts of the class diagram match the code in detail: Payment Processing and Fees. The other parts show the planned design: some have in-memory code, and some do not exist yet. See [payments-integration.md](../payments-integration.md).

All six diagrams were rendered with PlantUML 1.2026.10 without errors. The class diagram is very wide, so export it as SVG to read it.

| Diagram | File |
|---|---|
| Use-case diagram | [use_case_diagram.puml](use_case_diagram.puml) |
| Domain class diagram (v0.5) | [domain-class.puml](domain-class.puml) |
| Sequence: pay a bill | [pay_bill_sequence.puml](pay_bill_sequence.puml) |
| Sequence: refund a failed payment | [failed_payment_refund_sequence.puml](failed_payment_refund_sequence.puml) |
| State diagram of the payment | [payment_state_diagram.puml](payment_state_diagram.puml) |
| ER diagram of the database (v1.2) | [erd.puml](erd.puml) |

## Assumptions (A#) used in the diagrams

| ID | Assumption | Used in |
|---|---|---|
| A1 | US-02 names no actor for upgrading a customer to verified, so the Admin is the actor (decision Q1). | Use case |
| A2 | Promotion windows (US-16) are configured through "Update Fees & Limits". | Use case |
| A3 | Any limit, velocity, blocked-account or insufficient-funds failure moves `Initiated -> Rejected` before any money is held. An invalid amount, a payer who is not allowed or a changed total is refused before a payment is created. | Pay a bill, state |
| A4 | For TopUpNet the payer gets a pending result at once (payment stays `SentToBiller`); the final outcome arrives by notification and transaction history. | Both sequences |
| A5 | `Unknown` is left only on a verified outcome: a re-query answer, a valid callback, or authoritative reconciliation evidence (decision Q5). | Refund sequence, state |
| A6 | Every state change is committed atomically with its ledger entries. | Both sequences |
| A7 | `total = amount + fee`, calculated with exact decimals, never floating point. | Pay a bill |
| A8 | Agent commission is 40% of the service fee by default. The rate is captured when the payment starts, and the commission is credited to the agent's wallet when the payment completes. | Pay a bill |
| A9 | Re-queries run at +1, +5 and +15 minutes measured from entering `Unknown`, not from the previous retry. | State |
| A11 | Audit records are written in the same transaction as the money movement. | Pay a bill |

## Resolved questions (Q#)

| ID | Question | Decision |
|---|---|---|
| Q1 | Who upgrades a customer to verified (US-02)? | The Admin, after checking the customer's documents. |
| Q2 | US-11 makes `Completed` final, but US-27 refunds completed payments. Which wins? | `Completed` stays final, as section 2.5 of the brief requires. US-27 is a Could and is deferred. If it is built later, it is a separate support-approved refund record with its own ledger credit and audit record, the payment stays `Completed`, and no new payment state is added. |
| Q4 | Does the 10-second timeout apply to the asynchronous TopUpNet? | The 10 seconds apply to the first live answer. TopUpNet's "accepted" keeps the payment in `SentToBiller`; if no final callback arrives within 15 minutes of "accepted", the payment becomes `Unknown`. |
| Q5 | Can reconciliation change a payment's state? | An authoritative positive match may resolve `Unknown -> Completed`, and only complete authoritative evidence of non-receipt may resolve `Unknown -> Failed`. Every other difference, including a final payment that disagrees with the settlement file (hard case 7), is flagged for support and never applied automatically. |

These decisions match `docs/requirements.md` section 5 and `docs/architecture.md`.
