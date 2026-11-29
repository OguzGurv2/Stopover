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
| 5     | Local NestJS backend, PostgreSQL and Redis              | Not started |
| 6     | Automated testing, CI/CD and documentation              | Not started |
| 7     | UI refinement and optional micro-frontend demonstration | Not started |

## Quick start

Requires Node 22 and pnpm 10.

```sh
pnpm install --frozen-lockfile
pnpm lint && pnpm typecheck && pnpm test
pnpm build            # packages, API and the static site in apps/web/out
pnpm test:e2e         # Playwright against apps/web/out (PW_CHANNEL=chrome for installed Chrome)
```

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
