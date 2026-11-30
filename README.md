<div align="center">

<img src="apps/web/public/stopover-wordmark.svg" width="240" alt="Stopover" />

# Short stays, full price up front

[![TypeScript](https://img.shields.io/badge/TypeScript-075B83?style=for-the-badge&logo=typescript&logoColor=white)](package.json)
[![Next.js](https://img.shields.io/badge/Next.js-10283A?style=for-the-badge&logo=nextdotjs&logoColor=white)](apps/web/package.json)
[![NestJS](https://img.shields.io/badge/NestJS-10283A?style=for-the-badge&logo=nestjs&logoColor=white)](apps/api/package.json)
[![PostgreSQL](https://img.shields.io/badge/PostgreSQL-10283A?style=for-the-badge&logo=postgresql&logoColor=white)](compose.yaml)

[![Quality](https://github.com/OguzGurv2/Stopover/actions/workflows/quality.yml/badge.svg)](https://github.com/OguzGurv2/Stopover/actions/workflows/quality.yml)
[![Local API integration](https://github.com/OguzGurv2/Stopover/actions/workflows/api-integration.yml/badge.svg)](https://github.com/OguzGurv2/Stopover/actions/workflows/api-integration.yml)
[![License: MIT](https://img.shields.io/badge/License-MIT-075B83?style=flat-square)](LICENSE)

</div>

---

## What's New? · A redesigned Stopover

The new wordmark brings deep blue and pale cyan to the marketplace. Start a search from the
homepage or jump to a city in one click. The stay, booking, and Trips screens share the same
type, colours, and interaction details. [Design notes](docs/design.md)

Stopover is a fictional accommodation marketplace. Search for a stay, reserve a room, and cancel
it in Trips. The static demo runs in your browser. Run the same frontend with NestJS, PostgreSQL,
and Redis to exercise transactional booking and measure the search cache.

---

## Table of Contents

- [Demo](#demo)
  - [Browser walkthrough](#browser-walkthrough)
  - [Local API walkthrough](#local-api-walkthrough)
- [Features](#features)
- [Tech Stack](#tech-stack)
- [Getting Started](#getting-started)
- [Making It Your Own](#making-it-your-own)
- [Deploying to Vercel](#deploying-to-vercel)
- [Project Structure](#project-structure)
- [Architecture Notes](#architecture-notes)
- [Customising the Theme](#customising-the-theme)
- [Changelog](#changelog)
- [Roadmap](#roadmap)
- [License](#license)

---

## Demo

[Open the live demo](https://stopover.oguzgur.com/) · [Follow the browser walkthrough](#browser-walkthrough)

<table>
  <tr>
    <td align="center"><b>Desktop</b></td>
    <td align="center"><b>Mobile</b></td>
  </tr>
  <tr>
    <td valign="top"><img src="docs/media/stopover-desktop.webp" width="760" alt="Desktop search with the Lisbon tram photograph, date fields, filters, and stay prices" /></td>
    <td valign="top"><img src="docs/media/stopover-mobile.webp" width="240" alt="Mobile search with the Stopover wordmark, city shortcuts, and stacked date fields" /></td>
  </tr>
</table>

### Browser walkthrough

1. Search Amsterdam with future dates, open a stay, and reserve a room. Open **Trips** to see
   the reservation. You can cancel it there after checking the experiment funnel.
2. Open **Engineering → Experiments**. In **Your demo interactions**, inspect the funnel from
   your search and reservation. In **Simulated participants**, inspect conversion uplift and
   its confidence interval. With the default settings, set **B exposures lost** to 8% to see a
   sample ratio mismatch block the decision. The experiment tests whether showing the total
   price, its breakdown, and cancellation terms up front increases reservations per exposed
   participant. Cancellation rate is the guardrail.
3. Open **Engineering → Reliability → Measured in this browser**. Select **Start workload** for
   a baseline, enable **Peak-hour slowdown**, and select **Run again**. Compare the latency and
   availability objectives, then turn the scenario off. Switch to **Simulated 28 days** to
   inspect the error-budget burn-down and burn-rate alerts for seeded incidents.
4. Search for the same destination and dates before and during **Full outage** to see the last
   successful results and their age. Turn the outage off and select **Try live search again**.
   For a booking exercise, enable **Booking timeouts** before confirming a new reservation.
   When the result is uncertain, turn the scenario off and select **Check and finish
   reservation**. The retry uses the original idempotency key, and Trips shows one reservation
   for that attempt.

Demo reservations, experiment events, and telemetry are scoped to the browser profile.
To compare only the refreshed cards, stop the current experiment and choose **Start a new run**
before collecting exposures.
[Experiment analysis assumptions](docs/adr/0003-honest-experiment-analysis.md#assumptions-shown-on-the-dashboard),
[reliability scenarios](docs/reliability-scenarios.md)

### Local API walkthrough

1. Start the seeded stack using the [local full stack instructions](#local-full-stack).
2. Run a dated search, reserve a room, and cancel it in **Trips**. The API updates inventory
   in PostgreSQL and invalidates affected dated search results.
3. In **Engineering → Experiments → Local API interactions**, inspect the funnel built from
   events stored in PostgreSQL. In **Engineering → Reliability → Local API**, inspect timings
   recorded by NestJS.
4. Follow the [live API checks and benchmark guide](docs/benchmarks/README.md) to exercise
   competing reservations and compare cached searches with cache bypass.

---

## Features

| Feature                            | Description                                                                                                                                                          |
| ---------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Stay search**                    | Browse a seeded catalog, filter stays, and check availability and prices for your dates.                                                                             |
| **Reservations and Trips**         | Reserve and cancel rooms. Retry an uncertain booking with the same idempotency key.                                                                                  |
| **Search-card experiment**         | Assign anonymous participants deterministically, deduplicate exposures within a run, and analyse conversion and cancellation with fixed-horizon checks.              |
| **Reliability dashboard**          | Inspect availability and latency objectives, error budgets, and burn-rate alerts. Keep browser measurements, simulated history, and local API measurements separate. |
| **Failure and recovery scenarios** | Simulate slow reads, outages, and booking timeouts. Try stale search results, browse-only stays, and idempotent booking recovery.                                    |
| **Local data and cache**           | Update inventory transactionally in PostgreSQL and use versioned Redis keys for dated search results.                                                                |

---

## Tech Stack

| Layer                 | Technology                                        |
| --------------------- | ------------------------------------------------- |
| Language and tooling  | TypeScript, Node.js 22, pnpm workspaces           |
| Web                   | Next.js App Router, React, Tailwind CSS           |
| Browser storage       | IndexedDB with an in-memory fallback              |
| Local API and storage | NestJS, Prisma, PostgreSQL, Redis, Docker Compose |
| Shared validation     | Zod                                               |
| Tests and CI          | ESLint, Vitest, Playwright, axe, GitHub Actions   |
| Static hosting        | Vercel and a manual GitHub Pages workflow         |

---

## Getting Started

### Prerequisites

- Node.js 22.22.3 or later on the Node 22 line and pnpm 10.28.0. [Toolchain and version pins](docs/dependency-versions.md)
- Docker with Docker Compose for the local full stack.

Run commands from the repository root.

### Install and run the browser demo

```sh
git clone https://github.com/OguzGurv2/Stopover.git
cd Stopover
pnpm install --frozen-lockfile
pnpm build:web
node apps/web/e2e/serve.mjs 4173 apps/web/out
```

Open <http://127.0.0.1:4173/>. The web app defaults to demo mode in a fresh terminal.
Use `pnpm dev:web` for hot reload.

### Local full stack

Start PostgreSQL and Redis, migrate and seed the database, then start the API.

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

In Bash, use `NEXT_PUBLIC_STOPOVER_MODE=local pnpm dev:web`. Open <http://localhost:3000/>.
The API defaults to <http://localhost:4000> and exposes `GET /health`. If you set a different
`PORT` for NestJS, set `NEXT_PUBLIC_API_URL` before starting or building the web app.

Compose binds both datastores to loopback. If a port is occupied, set `STOPOVER_POSTGRES_PORT`
or `STOPOVER_REDIS_PORT` before running Compose. Set the matching `DATABASE_URL` or `REDIS_URL`
before running the migration, seed, and API commands. Use `docker compose stop` to stop the
containers and keep local reservations.

### Build and verify

Run the demo checks in a fresh terminal using the default demo mode.

```sh
pnpm lint
pnpm typecheck
pnpm test
pnpm build:web
pnpm --filter @stopover/web exec playwright install chromium
pnpm test:e2e
```

The demo Playwright suite serves the static export. Set `PW_CHANNEL=chrome` to use an installed
Chrome. [Demo Playwright tests](apps/web/e2e)

For the local-mode browser suite, leave the seeded API and datastores running. Build the
local-mode export and run the separate Playwright config from the repository root.

```powershell
$env:NEXT_PUBLIC_STOPOVER_MODE = 'local'
pnpm build:web
pnpm --filter @stopover/web exec playwright test --config playwright.local.config.ts
```

The live API suite covers concurrent reservations, idempotency, and dated search cache
invalidation against PostgreSQL and Redis.
[CI workflows](.github/workflows), [live API checks and benchmark reproduction](docs/benchmarks/README.md)

---

## Making It Your Own

| To change                                         | Edit                                                                                                                                                                         |
| ------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Synthetic destinations, stays, rooms, and reviews | [Fixture generator](fixtures/src/generator.ts) and [seeds](fixtures/src/seeds.ts). Run `pnpm fixtures:generate` and seed a fresh local database to load the updated catalog. |
| Search-card experiment plan and guardrails        | [Experiment configuration](packages/experimentation/src/config.ts)                                                                                                           |
| Browser failure presets                           | [Fault configuration](apps/web/src/platform/faults/config.ts)                                                                                                                |

---

## Deploying to Vercel

The live demo uses Vercel Hobby and deploys from `main` as a static site.

1. Import `OguzGurv2/Stopover` or your fork and keep the repository root as the root directory.
2. Select the **Other** framework preset. Set the install command to
   `pnpm install --frozen-lockfile`, the build command to `pnpm build:web`, and the output
   directory to `apps/web/out`.
3. Set `NEXT_PUBLIC_STOPOVER_MODE=demo` and deploy. The live demo serves the export from the
   domain root with `NEXT_PUBLIC_BASE_PATH` unset.
   [Vercel build settings](https://vercel.com/docs/deployments/configure-a-build),
   [Next.js export configuration](apps/web/next.config.ts)

### Optional GitHub Pages deployment

1. In **Settings → Pages → Build and deployment**, set **Source** to **GitHub Actions**.
   [GitHub Pages setup](https://docs.github.com/en/pages/getting-started-with-github-pages/configuring-a-publishing-source-for-your-github-pages-site#publishing-with-a-custom-github-actions-workflow)
2. Open **Actions → Publish static demo → Run workflow**, select `main`, and run it.
   [Running a workflow manually](https://docs.github.com/en/actions/how-tos/manage-workflow-runs/manually-run-a-workflow)
3. Open the URL reported by the workflow or shown in **Settings → Pages**.

The [Pages workflow](.github/workflows/pages.yml) serves `apps/web/out` and supplies the site's
base path at build time. Project sites use a path such as `/Stopover`.

---

## Project Structure

```
apps/
  web/             Next.js routes, marketplace and engineering UI, browser and HTTP adapters
  api/             NestJS routes, Prisma migrations, PostgreSQL transactions, Redis cache
packages/
  contracts/       Shared Zod schemas and service contracts
  domain/          Search, pricing, reservation, and reliability logic
  experimentation/ Assignment, exposure tracking, and statistical analysis
  ui/              Shared components and theme tokens
fixtures/          Seeded synthetic catalog and generator
docs/              Architecture, decisions, design, and verification notes
compose.yaml       Local PostgreSQL and Redis
```

---

## Architecture Notes

### Browser and local modes

The web app's service container selects a browser adapter or an HTTP adapter. Both use shared
contracts, business rules, and the same synthetic catalog. The platform layer handles telemetry,
deadlines, and retries. The demo emulates bookings and idempotency in IndexedDB and falls back
to memory when IndexedDB is unavailable.
[Architecture](docs/architecture.md), [module map](docs/architecture.md#module-map),
[mode decision](docs/adr/0001-demo-and-local-modes.md), [demo adapter](docs/architecture.md#demo-adapter-phase-2)

In local mode, PostgreSQL updates inventory and records the idempotency key in the booking
transaction. Dated Redis search keys include a destination version that changes in the same
transaction as a booking or cancellation. Local identity is anonymous, and in-memory API
telemetry resets when NestJS restarts.
[Reservation transactions](docs/adr/0004-transactional-reservations.md),
[versioned read cache](docs/adr/0005-versioned-redis-read-cache.md)

### Experiments and reliability

Anonymous IDs keep experiment assignments stable across reloads. Exposure is logged when assigned
cards appear. The same participant-level analysis checks sample ratio mismatch, uncertainty,
and the cancellation guardrail across simulated and observed data. Simulated rates are
hypothetical, and one browser's events illustrate instrumentation.
[Assignment decision](docs/adr/0002-deterministic-assignment.md),
[analysis decision](docs/adr/0003-honest-experiment-analysis.md),
[statistics reference script](packages/experimentation/reference/reference_values.py)

Search and reservations each have availability and latency objectives. A sold-out response
counts as a valid answer for availability and is tracked as a reservation failure. Browser
timings include retries and simulated backend delays, with compressed time windows for alerts.
The cache benchmark covers a single query on one Windows host.
[SLI and SLO definitions](docs/adr/0006-slis-slos-error-budgets.md),
[percentile reference script](packages/domain/reference/percentile_reference.py),
[benchmark limits](docs/benchmarks/README.md#limitations)

---

## Customising the Theme

Change colours, typography, and control shapes in [theme.css](packages/ui/src/theme.css).
The web app imports those tokens in [globals.css](apps/web/src/app/globals.css) and loads its local
font in [layout.tsx](apps/web/src/app/layout.tsx). The same
[wordmark](apps/web/public/stopover-wordmark.svg) appears in the site and this README. The
[favicon](apps/web/src/app/icon.svg) uses the wordmark's second “O”.
[Design notes](docs/design.md)

---

## Changelog

<details>
<summary><b>Brand and marketplace refresh</b></summary>

- Adopted the new wordmark, favicon, and blue and cyan palette.
- Rebuilt the search entry point around Lisbon street photography and city shortcuts.
- Added interaction motion with support for reduced-motion preferences.

</details>

<details>
<summary><b>Dashboard chart controls</b></summary>

- Shared chart controls across the engineering dashboards.
- Added keyboard navigation for chart data points and Escape dismissal for tooltips.

</details>

<details>
<summary><b>Local full stack and verification</b></summary>

- Added the NestJS API, transactional PostgreSQL reservations, and versioned Redis search caching.
- Added live API checks, local-mode browser tests, and a manual GitHub Pages workflow.

</details>

<details>
<summary><b>Browser marketplace and engineering dashboards</b></summary>

- Added stay search, browser reservations, and Trips.
- Added the search-card experiment, failure scenarios, and reliability dashboards.

</details>

---

## Roadmap

- [x] Build a static marketplace with search, reservations, and cancellation.
- [x] Add experiment analysis and a reliability dashboard with browser failure scenarios.
- [x] Add a local API with transactional inventory and a versioned search cache.
- [x] Verify both modes in CI and document the benchmark workload.

[Implementation plan and phase status](docs/implementation-plan.md)

---

## License

Stopover's code is [MIT licensed](LICENSE). Room photos are Unsplash stock images loaded from its
CDN, with building drawings as fallbacks. [Photo and font credits](docs/credits.md)
