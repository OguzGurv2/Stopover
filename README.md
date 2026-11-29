# Stopover

A small accommodation marketplace built to demonstrate product engineering practices: A/B
experimentation, service reliability (SLIs, SLOs, error budgets), relational data integrity and
modular frontend architecture. The public demo is a static site with in-browser services and
synthetic data; a local mode runs the same frontend against a NestJS API with PostgreSQL and Redis.
All properties, prices, reviews and reservations are fictional.

**Work in progress**, built in phases. A full README (setup, deployment, experiment and reliability
walkthroughs, benchmarks, limitations) arrives with Phase 6.

| Phase | Scope                                                   | Status      |
| ----- | ------------------------------------------------------- | ----------- |
| 1     | Repository setup, architecture plan, shared contracts   | Done        |
| 2     | Static marketplace demo with synthetic data             | Done        |
| 3     | Experimentation module and dashboard                    | Done        |
| 4     | Reliability instrumentation and failure simulation      | Done        |
| 5     | Local NestJS backend, PostgreSQL and Redis              | Done        |
| 6     | Automated testing, CI/CD and documentation              | Not started |
| 7     | UI refinement and optional micro-frontend demonstration | Not started |

## Quick start

Requires Node 22.22.3 or newer on the Node 22 line and pnpm 10.

```sh
pnpm install --frozen-lockfile
pnpm lint && pnpm typecheck && pnpm test
pnpm build            # packages, API and the static site in apps/web/out
pnpm test:e2e         # Playwright against apps/web/out (PW_CHANNEL=chrome for installed Chrome)
```

## Run the local backend

With Docker running and dependencies installed, start the datastores, apply migrations and seed
the synthetic catalog and inventory.

```sh
docker compose up -d --wait
pnpm db:migrate
pnpm db:seed
pnpm dev:api
```

In a separate PowerShell terminal, set the mode and start the web app.

```powershell
$env:NEXT_PUBLIC_STOPOVER_MODE = 'local'
pnpm dev:web
```

Open <http://localhost:3000>. The web app defaults to `http://localhost:4000` for the API.
Override that URL at build time with `NEXT_PUBLIC_API_URL` if using a different API port.
The local API uses loopback for the HTTP server and both datastores. Stop the datastore
containers with `docker compose stop` to keep the local reservations between runs.
If the datastores' default ports are occupied, set `STOPOVER_POSTGRES_PORT` and `STOPOVER_REDIS_PORT`
before running Compose. Set `DATABASE_URL` and `REDIS_URL` to the same ports before running the
migration, seed and API commands.

See [Phase 5 local API verification](docs/benchmarks/README.md) for the live integration tests
and the cached versus uncached search workload.

Room photos are Unsplash stock images ([credits](docs/credits.md)); design notes are in
[docs/design.md](docs/design.md).

The search-card A/B test runs in the demo: search results show each anonymous participant a
deterministic variant, and `/engineering/experiments/` analyses both a seeded simulation and the
events your own clicks record in the browser. Statistics reference values can be recomputed
with `python3 packages/experimentation/reference/reference_values.py` (needs SciPy, statsmodels
and mmh3; nothing in the build uses Python).

`/engineering/reliability/` shows SLIs against the example objectives, error budgets and
burn-rate alerts, measured in your browser and over a simulated 28 days. Switch on failure
scenarios there (slow responses, cache misses, an outage, partial failures, timeouts,
reservation conflicts) and watch the marketplace degrade and recover; see
[docs/reliability-scenarios.md](docs/reliability-scenarios.md). Percentile reference values can be
recomputed with `python3 packages/domain/reference/percentile_reference.py` (needs NumPy). Demo
windows and synthetic workloads do not establish production reliability.

See [docs/implementation-plan.md](docs/implementation-plan.md),
[docs/architecture.md](docs/architecture.md) and [docs/adr](docs/adr).

## Licence

[MIT](LICENSE)
