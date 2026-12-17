# PayLink — Deployment Comparison

**Phase 2 | Owner: Person 4 (DevOps) | One-page comparison required by the brief**

We compare our actual deployment, Docker Compose on one local machine (deployed by the CI self-hosted runner on `main`), with two cloud alternatives. All three run the same images: `app`, `notifications-worker`, `reconciliation-worker`, mock billers, PostgreSQL and Redis.

| | Local Docker Compose (current) | (a) Single cloud VM running Compose | (b) Managed container service |
|---|---|---|---|
| Example | Team laptop / lab PC, self-hosted GitHub runner | AWS EC2 `t3.large` or Azure `B2ms` (2 vCPU, 8 GB), same `docker-compose.yml` | AWS ECS Fargate + RDS PostgreSQL + ElastiCache Redis, or Azure Container Apps + Azure Database for PostgreSQL + Azure Cache for Redis |
| What changes for us | Nothing | Install Docker on the VM, copy `.env`, open port 443 behind a reverse proxy | Push images to a registry (ECR/ACR), write task/app definitions, move DB and Redis to managed services |

## Cost (rough monthly estimates)

These are **estimates only**, from public on-demand list prices in late 2026, one region, no free tier or student credits, at an assumed rate of 1 USD ≈ 50 EGP. Check the provider's pricing calculator before relying on them.

| Option | Main items | Estimate / month |
|---|---|---|
| Local Compose | Hardware we already own; electricity | ~0 USD cloud cost |
| (a) Single VM | VM ~60 USD, 50 GB disk ~5 USD, snapshots ~5 USD | **~70 USD ≈ 3,500 EGP** |
| (b) Managed | 2 app tasks + 2 worker tasks ~55 USD, managed PostgreSQL (Multi-AZ, small) ~60 USD, managed Redis ~15 USD, load balancer ~20 USD, NAT/egress ~35 USD | **~185 USD ≈ 9,250 EGP** |

## Scaling to the 100 payments/second target

- **Local Compose:** fine for the load-test demo, but bounded by one machine's CPU and disk. The usual bottleneck is PostgreSQL row locks on hot wallets, not Node.js. We can run more `app` replicas behind a proxy on the same host, but they still share that host.
- **(a) Single VM:** same shape as local, so 100 payments/s is realistic if wallet transactions stay short. It only scales vertically (bigger VM, which means a restart), and there is no automatic scaling.
- **(b) Managed:** app and workers autoscale horizontally on CPU or request count. The database is scaled separately (bigger instance, read replicas for reports). Redis pub/sub at 100 events/s is trivial on any option. This is the only option that absorbs spikes without anyone acting.

## Risk

| Risk | Local Compose | (a) Single VM | (b) Managed |
|---|---|---|---|
| Data loss | **High**: one disk, the `db-data` volume is lost if the machine dies or someone runs `docker compose down -v` | Medium: disk snapshots, but we must schedule and test restores ourselves | Low: automated backups and point-in-time restore for PostgreSQL |
| Availability | Low: laptop off or asleep means downtime; no failover | Medium: single VM is a single point of failure; provider SLA on the VM only | High: multiple tasks across zones, Multi-AZ database failover |
| Ops burden | Low for a demo; none of it is production-grade | **High**: we patch the OS, Docker, PostgreSQL and Redis, manage TLS and backups | Medium: no servers to patch, but more cloud config (IAM, networking, registries) to learn |
| Secrets | `.env` on a dev machine, dev-only passwords in `docker-compose.yml` | `.env` file on the VM; must be locked down and rotated by hand | Provider secret store (AWS Secrets Manager / Azure Key Vault) injected at runtime; access via IAM roles |

Two risks apply to every option. Redis pub/sub does not keep messages, so an event published while a worker is down is lost; the transactional outbox in `docs/architecture.md` §10 addresses this. Rollback means redeploying the previous image tag, never rolling back financial data.

## Recommendation

For this project, keep **local Docker Compose**: the brief requires a local deployment from CI, it costs nothing, and it is what we demo. For a real launch handling customer money, choose **(b) the managed container service**. It costs about 2.5 times the VM, but it is the only option that meets the 100 payments/s target with autoscaling, removes the single point of failure and gives tested database backups and a proper secret store. A single VM (a) is acceptable only as a short, low-traffic pilot, and only with daily automated database backups that we have restored at least once.
