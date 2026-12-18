# Load and outage tests

`payments.js` is a [k6](https://k6.io) script. It registers customers, tops up their wallets, then pays ElectroCo bills at a fixed rate. The velocity rule allows only 5 payments a minute per account, so the payments are spread over 1300 accounts.

## Run it

Start the whole stack, then:

```sh
k6 run -e BASE_URL=http://localhost:3000 loadtest/payments.js
```

For the biller outage test, first make AquaCo answer after 12 seconds, then send 10 of the 100 payments a second to it:

```sh
curl -X POST -d '{"mode":"slow"}' http://localhost:4002/control
k6 run -e BASE_URL=http://localhost:3000 -e OUTAGE_RATE=10 loadtest/payments.js
curl -X POST -d '{"mode":"ok"}' http://localhost:4002/control
```

## Results (2026-12-18)

**Where:** one laptop with an Intel Core i7-14700HX and 16 GB of memory, Windows, Node.js 24 and PostgreSQL 17.12. Docker was not available, so the app, the three mock billers and PostgreSQL ran directly on the laptop, without Redis. Notifications were switched off in the app, as in Docker Compose, where a separate worker sends them. k6 ran on the same laptop.

| Test | Payments | Rate | Completed | Failed requests | 95% faster than | Slowest |
|---|---|---|---|---|---|---|
| 100 payments a second for 1 minute | 6001 | 100 a second, every second | 6001 | 0 | 26.8 ms | 69 ms |
| Same, while AquaCo does not answer | 5401 ElectroCo, 600 AquaCo | 90 + 10 a second | 5401 ElectroCo | 0 | 29.6 ms (ElectroCo) | 78 ms |

**Outage:** ElectroCo payments were almost as fast as without the outage. All 600 AquaCo payments became `Unknown` after the 10-second limit, and their 7,500.00 EGP stayed held. None was refunded.

**Money:** after both tests the database had no payment with two holds or two captures, no wallet below zero, exactly one capture for every completed payment, and an audit record for every ledger entry.

**A bug the test found:** the first run stopped after 30 seconds and the whole app hung. When a payment was saved, the code that announces it looked up the biller's name while still holding the payment's database connection. Under load, all 10 connections waited for a free one. The announcement now runs after the connection is released, and a test checks this. After the restart, the recovery job finished the 15 payments that the hang had stopped.
