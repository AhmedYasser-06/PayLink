# Quality Analysis: Performance, Availability and Modifiability

This page evaluates the layered modular monolith chosen in [ADR-001](adr/ADR-001-architecture-style.md). It is based on the code of 2026-12-17, mainly Payments and Fees. Measured on 2026-12-18 on one laptop, without Docker: see [loadtest/README.md](../loadtest/README.md).

## Performance

**Target:** 100 payments per second for one minute. **Met:** 6001 payments in one minute, all completed, 95% answered within 27 ms, on one laptop.

- **Helps:** modules call each other in memory. No database transaction stays open during a biller call, so a slow biller does not block database connections.
- **Limits:** a normal payment needs three short write transactions. Payments from the same wallet must wait for each other, so a busy agent is slower than many separate customers. Balances are added up from the ledger, which takes longer as a wallet's history grows.
- **Found by the test:** the app hung after 30 seconds, because saving a payment waited for a second database connection. This is fixed.
- **Next step:** repeat the test in Docker Compose with Redis, and with TopUpNet, which answers later.

## Availability

**Target:** an outage of one biller does not stop payments to the others. **Met with the mock billers:** while AquaCo did not answer, 5401 ElectroCo payments completed, and 95% were answered within 30 ms. The 600 AquaCo payments became `Unknown` with their money held.

- **Helps:** a biller call stops after 10 seconds, and the payment becomes `Unknown` with the money held. After a crash, a job can continue unfinished payments from the database, and never sends a payment again if it may already have been sent. This is tested, but the job does not run in the application yet.
- **Limits:** one application and one database mean that a failure of either stops everything. The job checks payments one at a time, so many unanswered payments to one biller delay the checks for the others.
- **Next step:** stop one mock biller during a test and pay through another. Notifications and Reconciliation already run as separate workers, which keeps their failures away from payments once Payments publishes events. Redis does not keep events while a worker is down, so a customer can miss a message.

## Modifiability

**Target:** a new biller changes only Biller Integration and configuration. **Not tested, because Biller Integration does not exist yet.**

- **Helps:** Payments knows only a small biller interface, not REST, XML or callbacks. Each fee formula is its own class.
- **Limits:** a new fee formula also needs a change to the fee selection and to the `fee_rules` table. Payments and Fees depend on each other. Module boundaries are checked only in reviews.
- **Next step:** the ElectroCo v2 change is the real test. The report must list the changed files.

## Summary

| Quality | What the monolith gives us | What we give up |
|---|---|---|
| Performance | Fast internal calls and short transactions | Modules cannot be scaled separately |
| Availability | Safe recovery, with few parts that can fail | One failure can stop the whole application |
| Modifiability | Clear modules in one repository | Boundaries depend on discipline |

We accept these trade-offs because correct money handling matters more here than separate scaling. Separate services would make a single payment transaction much harder.
