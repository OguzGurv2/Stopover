# Stopover

Stopover is a small accommodation marketplace built to show how search, reservations,
experimentation and service reliability fit together. Search for a stay, reserve a room and
cancel it in Trips. All properties, prices, reviews and reservations are fictional.

The static demo runs in the browser. Local mode uses the same frontend with a NestJS API,
PostgreSQL and Redis so you can verify transactional booking and measure the search cache.

[Open the live demo](https://stopover.oguzgur.com/)

## Quick start

Use Node **22.22.3 or newer on the Node 22 line** and **pnpm 10.28.0**. Run commands from the
repository root. [Toolchain and version pins](docs/dependency-versions.md)

```sh
pnpm install --frozen-lockfile
```

### Backend-free demo

In a fresh terminal, build and serve the same static export used by the live demo. The web app
defaults to demo mode.

```sh
pnpm build:web
node apps/web/e2e/serve.mjs 4173 apps/web/out
```

Open <http://127.0.0.1:4173/>. Try a dated Amsterdam search, open a stay and reserve a room.
Then open **Trips** to cancel it or **Engineering** to explore the dashboards. For development
with hot reload, use `pnpm dev:web`.

### Local full stack

With Docker and Docker Compose running, start PostgreSQL and Redis, apply the migrations, seed
the synthetic catalog and inventory, then start NestJS.

```sh
docker compose up -d --wait
pnpm db:migrate
pnpm db:seed
pnpm dev:api
```

In another terminal, start the web app in local mode.

```powershell
$env:NEXT_PUBLIC_STOPOVER_MODE = 'local'
pnpm dev:web
```

In Bash or a similar shell, the equivalent is `NEXT_PUBLIC_STOPOVER_MODE=local pnpm dev:web`.
Open <http://localhost:3000/>. The API defaults to `http://localhost:4000` and exposes
`GET /health`. To change the HTTP port, set `PORT` for NestJS and `NEXT_PUBLIC_API_URL` before
starting or building the web app.

Compose binds both datastores to loopback. If a default port is occupied, set
`STOPOVER_POSTGRES_PORT` or `STOPOVER_REDIS_PORT` before running Compose, then point
`DATABASE_URL` or `REDIS_URL` at the matching port before running the migration, seed and API
commands. Use `docker compose stop` to stop the containers and keep local reservations.

## Publish the static demo

The live demo is deployed from `main` to Vercel Hobby as a static site. The Vercel project uses
the repository root, the **Other** preset, `pnpm install --frozen-lockfile`, the build command
`pnpm build:web` and the output directory `apps/web/out`. It sets
`NEXT_PUBLIC_STOPOVER_MODE=demo` and serves the export from the root of the domain.

### Optional GitHub Pages deployment

1. In the repository’s **Settings → Pages → Build and deployment**, set **Source** to **GitHub Actions**.
   [GitHub Pages setup](https://docs.github.com/en/pages/getting-started-with-github-pages/configuring-a-publishing-source-for-your-github-pages-site#publishing-with-a-custom-github-actions-workflow)
2. Open **Actions → Publish static demo → Run workflow**, select `main` and run it manually.
   [Running a workflow manually](https://docs.github.com/en/actions/how-tos/manage-workflow-runs/manually-run-a-workflow)
3. When deployment succeeds, open the URL reported by the workflow or shown in **Settings → Pages**.

Pages serves the demo export from `apps/web/out`. A project site is served under the repository
path, so its build uses `NEXT_PUBLIC_BASE_PATH=/<repo>` (for example, `/Stopover`).
[Next.js export configuration](apps/web/next.config.ts)

## Experiment walkthrough

Open **Engineering → Experiments** (`/engineering/experiments/`). The search-card experiment
tests whether putting the total price, its breakdown and cancellation terms up front leads to
more reservations per exposed participant. Cancellation rate is the guardrail.

1. In **Simulated participants** (`simulated`), inspect the seeded funnel, conversion uplift
   and confidence interval. With the default seed and settings, set **B exposures lost** to
   8%. The sample ratio mismatch blocks the decision. Try another seed or change the visitor
   count to see what happens to precision and decision readiness.
2. Run a dated search, open a stay and reserve a room. In **Your demo interactions**
   (`demo-interaction`), look for your exposure and the resulting funnel. An anonymous ID
   keeps your assignment stable across reloads, and exposure is recorded when the assigned
   cards appear. The event ID deduplicates repeated displays in the same run.
3. In local mode, **Local API interactions** (`local-api`) uses events stored by NestJS in
   PostgreSQL. The same participant-level analysis powers each view.

The analysis uses a fixed horizon, checks for sample ratio mismatch and reports uncertainty
and guardrail results. The simulator illustrates those checks with hypothetical rates, and a
single browser’s events illustrate instrumentation. [Assignment ADR](docs/adr/0002-deterministic-assignment.md),
[analysis ADR](docs/adr/0003-honest-experiment-analysis.md),
[statistics reference script](packages/experimentation/reference/reference_values.py)

## Reliability walkthrough

Open **Engineering → Reliability** (`/engineering/reliability/`).

1. In **Measured in this browser** (`measured-browser`), select **Start workload** for a baseline.
   Apply **Peak-hour slowdown** and select **Run again**. The preset adds 450 ± 150 ms per
   attempt and bypasses the demo cache for searches and stay details. Those reads report
   `bypass`. Search can burn its latency budget while meeting its availability objective.
   Turn the scenario off to recover.
2. Search for the same destination before and during **Full outage** to see the last successful
   results with their age. Turn the outage off and select **Try live search again** to recover.
   For a write-path example, apply **Booking timeouts** before confirming a reservation. When
   the outcome is uncertain, turn the scenario off and select **Check and finish reservation**.
   The same idempotency key recovers the original reservation, leaving one entry in Trips.
3. In **Simulated 28 days** (`simulated`), inspect the error-budget burn-down and burn-rate
   alerts for seeded incidents. In **Local API** (`measured-local-api`), inspect HTTP timings
   recorded by the running NestJS API in local mode.

Browser timings include retries and simulated backend delay. Search and reservations each have
availability and latency objectives, with error budgets and burn rates calculated per objective.
A sold-out response counts as a valid answer for availability and is tracked in reservation
failures. [Failure scenarios](docs/reliability-scenarios.md),
[SLI and SLO definitions](docs/adr/0006-slis-slos-error-budgets.md),
[percentile reference script](packages/domain/reference/percentile_reference.py)

## Architecture

- **Web** (`apps/web`) is a modular Next.js App Router app. Its service container selects a
  browser adapter or an HTTP adapter. Both use shared contracts, business rules and the same
  synthetic catalog. The platform layer handles client telemetry, deadlines and retries.
  [Architecture](docs/architecture.md), [demo and local modes ADR](docs/adr/0001-demo-and-local-modes.md)
- **Local API** (`apps/api`) uses NestJS and Prisma. PostgreSQL updates inventory and records
  the idempotency key in the booking transaction. Redis serves cached reads. Dated search keys
  include destination versions that change in the same transaction as a booking or cancellation.
  [Reservations ADR](docs/adr/0004-transactional-reservations.md),
  [cache ADR](docs/adr/0005-versioned-redis-read-cache.md)
- **Workspace packages** provide Zod contracts, pure domain logic, experiment assignment and
  analysis, and shared UI primitives. [Module map](docs/architecture.md#module-map),
  [design notes](docs/design.md), [implementation plan](docs/implementation-plan.md)

## Testing and benchmarks

Run the demo checks from a fresh terminal using the default demo mode.

```sh
pnpm lint
pnpm typecheck
pnpm test
pnpm build:web
pnpm --filter @stopover/web exec playwright install chromium
pnpm test:e2e
```

Vitest covers shared business rules, experiment statistics, reliability maths and adapters.
The demo Playwright suite serves the static export and covers booking, accessibility,
experiment behaviour and recovery from failures. Set `PW_CHANNEL=chrome` to use an installed
Chrome for the demo suite. [Demo Playwright tests](apps/web/e2e)

Keep PostgreSQL, Redis and the seeded NestJS API running. In the PowerShell test terminal,
from the repository root, build a local-mode static export before running the separate suite.
Playwright serves that export from `apps/web/out`.

```powershell
$env:NEXT_PUBLIC_STOPOVER_MODE = 'local'
pnpm build:web
pnpm --filter @stopover/web exec playwright test --config playwright.local.config.ts
```

GitHub Actions has checks for the demo and local modes. The live API tests cover concurrent
reservations, idempotency and dated-search cache invalidation against PostgreSQL and Redis.
The Phase 5 workload completed 4,000 searches on a single Windows host, with p50 of 36–46 ms
for warm cache hits and 87–97 ms for bypassed searches.
[CI workflows](.github/workflows), [live API checks and benchmark reproduction](docs/benchmarks/README.md)

## Limitations

- Demo reservations, experiment events and telemetry are scoped to the browser profile. Booking
  and idempotency are emulated with IndexedDB. The app uses in-memory storage if IndexedDB is
  unavailable. [Demo adapter](docs/architecture.md#demo-adapter-phase-2)
- The local stack is for development on loopback. Identity is anonymous, bookings are fictional
  and local API telemetry is held in memory and resets on restart.
  [Architecture](docs/architecture.md)
- The experiment illustrates fixed-horizon analysis with synthetic or local interactions. Browser
  reliability windows are compressed 60×, and the Windows benchmark measures one query on one
  host. The results describe these demo workloads. [Analysis assumptions](docs/adr/0003-honest-experiment-analysis.md#assumptions-shown-on-the-dashboard),
  [reliability scenarios](docs/reliability-scenarios.md), [benchmark limits](docs/benchmarks/README.md#limitations)

## Licence and credits

Stopover’s code is MIT licensed. Room photos are Unsplash stock images loaded from its CDN,
with the stay’s building drawing as a fallback. [MIT licence](LICENSE),
[photo and font credits](docs/credits.md)
