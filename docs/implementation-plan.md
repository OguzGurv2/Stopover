# Implementation plan

The goal is a small, well-engineered application whose trade-offs can be explained in an interview,
not a large feature list. Each phase ends with passing `pnpm lint && pnpm typecheck && pnpm test`,
a short decision log and a review before the next phase.

## Scope

**Minimum viable scope (required for done)**

- Marketplace: destination search with dates, guests, price/rating/amenity filters and sorting, all
  in the URL; cursor pagination; stay details; availability; simulated reservation and
  cancellation; "my trips". Loading, empty, error and retry states; keyboard and screen-reader paths.
- Experimentation: definitions, deterministic hashed assignment with traffic allocation, persistent
  anonymous ids, feature flags, deduplicated exposure tracking, funnel and conversion analysis with
  absolute/relative uplift, confidence intervals, two-proportion z-test, SRM check, explicit
  guardrails (insufficient sample, zero conversions, peeking warning). One real experiment: search
  card design A/B. Seeded simulator and dashboard, with simulated data kept separate from demo
  interactions.
- Reliability: telemetry recorder (count, success ratio, error rate, p50/p95/p99, cache hit rate,
  timeouts, reservation failures), SLOs for search and reservations, error budget over a
  configurable window, fault injection (latency, cache misses, outage, partial failure, timeout,
  reservation conflict), bounded retries and visible recovery. All metrics labelled by source.
- Local stack: NestJS API implementing the same contracts, PostgreSQL schema with keys, indexes and
  constraints, transactional idempotent reservations, Redis cache with explicit invalidation,
  migrations and deterministic seed, structured logs and timings, a reproducible workload script.
- Tests (unit, API integration, Playwright against the static export), GitHub Actions, README and
  ADRs 1–7.

**Should have:** sample-size / minimum-detectable-effect calculator; burn-rate view; route-level code
splitting measured and documented.

**Stretch (Phase 7, only if the core is complete):** one independently built Web Component widget
with its own build, documented as distinct from the modular main app.

## Phases

| Phase                  | Delivers                                                                                                                                   | Exit criteria                                                                              |
| ---------------------- | ------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------ |
| 1. Setup and contracts | Workspace, toolchain, contracts, domain logic, fixtures, app skeletons, plan, architecture, ADR 0001                                       | Clean clone: install, lint, typecheck, test, build pass; static export exists              |
| 2. Static marketplace  | Design tokens and `docs/design.md`, `packages/ui`, demo adapter + IndexedDB overlay, marketplace and reservation features, participant id  | Search → details → reserve → cancel works offline from `out/`; component and adapter tests |
| 3. Experimentation     | `packages/experimentation`, exposure and event pipeline, search-card experiment, simulator, `/engineering/experiments` dashboard, ADRs 2–3 | Assignment and statistics edge cases tested; dashboard reacts to simulator inputs          |
| 4. Reliability         | Telemetry recorder, fault injector, retry/timeout policy, SLO and error-budget maths, `/engineering/reliability` dashboard, ADR 6          | Each failure scenario shows degradation and recovery; percentile and budget maths tested   |
| 5. Local backend       | NestJS modules, Prisma schema and migrations, seed, Redis caching, HTTP adapter, Docker Compose, workload script, ADRs 4–5                 | Shared adapter tests pass against the API; concurrency and idempotency integration tests   |
| 6. Quality and docs    | Playwright suite, GitHub Actions, README, benchmark write-up                                                                               | CI green for both modes; README complete                                                   |
| 7. Refinement          | UI polish, accessibility pass, optional widget, ADR 7                                                                                      | Screenshots at 360/768/1280 px reviewed                                                    |

## Risks and mitigations

| Risk                                                                              | Mitigation                                                                                                                                                      |
| --------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Demo and local modes drift apart                                                  | Shared contracts and domain; the same adapter test suite runs against both (Phase 5); API responses schema-checked                                              |
| API inventory window vs derived inventory                                         | Domain rule: check-out within 180 days of today. Seed the window and top up the missing nights when the API starts.                                             |
| Static export limits (no per-request rendering, dynamic routes need known params) | Pre-render the landing and details shells; fetch data client-side; decide in Phase 2 between `generateStaticParams` for the 96 stays or a query-parameter route |
| Catalog size in the browser (about 0.5 MB of JSON, mostly reviews)                | Load the catalog lazily inside the demo adapter; split reviews from the search payload                                                                          |
| Misleading statistics                                                             | Guardrails encoded in the analysis code, not only in copy; tests for each edge case                                                                             |
| New major versions (Next 16, NestJS 12, TS 6, Vitest 5)                           | Versions checked against peer ranges and pinned by the lockfile ([dependency-versions.md](dependency-versions.md))                                              |
| Scope creep in dashboards                                                         | Minimum viable scope above is the bar; stretch only after Phase 6                                                                                               |

## Definition of done mapping

| Definition of done                                                  | Phase       | Evidence                                                   |
| ------------------------------------------------------------------- | ----------- | ---------------------------------------------------------- |
| Static demo works without backend infrastructure                    | 2, 6        | Playwright suite runs against `out/` with no API; CI job   |
| Local API and database start with documented commands               | 5, 6        | `docker compose up`, migrate, seed, `pnpm dev:api`; README |
| Search accommodations and simulate reservations                     | 2, 5        | Feature tests, adapter tests, e2e flow                     |
| Experiment assignment and analysis with configurable synthetic data | 3           | Unit tests; simulator controls on the dashboard            |
| Reliability dashboard shows failure scenarios and recovery          | 4           | Fault-injection tests and e2e scenarios                    |
| Core business rules have meaningful tests                           | 1–5         | Domain, experimentation and API integration suites         |
| CI passes for both modes                                            | 6           | GitHub Actions run                                         |
| Metrics accurately labelled                                         | 3, 4        | Source labels on every metric; review checklist            |
| README explains architecture and limitations                        | 6           | README, ADRs 1–7                                           |
| Owner can explain implementation and trade-offs                     | every phase | Phase reports with interview concepts                      |

## Phase 1 status

Done: toolchain and versions, package wiring proven from both apps, contracts, domain logic with
tests, fixtures with a byte-identical regeneration test, this plan, the architecture overview and
ADR 0001. `packages/experimentation` and `packages/ui` are empty skeletons by design.

## Phase 2 status

Done: design tokens and [design.md](design.md), `packages/ui` primitives with component tests, the
demo service container (lazy implementation chunk, IndexedDB with memory fallback, emulated
idempotency, simulated latency, deadlines, cancellation, interceptor seam), marketplace and
reservations features, stock room photos with facade-drawing fallback, and Playwright suites
(smoke, keyboard, no-JavaScript, error states, axe) against the static export, including a
`/stopover` base path build. `PRICE_CHANGED` was added to the contracts (owner decision 4).

## Phase 3 status

Done: `@stopover/experimentation` (assignment, flags, exposure ids, participant-level event
analysis with full accounting, Wilson / Newcombe / Katz intervals, pooled z-test, SRM, power,
fixed-horizon decision readiness, seeded simulator, peeking views) with statistics checked against
SciPy and statsmodels; the search-card experiment wired into search results through the flag; the
demo experiment service with browser-only start/stop; `/engineering/` and
`/engineering/experiments/`; ADRs 0002 and 0003; Playwright and axe coverage for the new pages.
Contract changes: experiment plan and metric roles, experiment-backed flags, both hash buckets
on assignments.

## Phase 4 status

Done: reliability maths in `@stopover/domain` (nearest-rank and linear percentiles checked
against NumPy, outcome classification, SLIs, SLO evaluation, event and time error budgets,
burn rates, multi-window alerts with window-derived thresholds and compressed time, request
summaries, a seeded 28-day history); `MetricsService` and the reliability vocabulary in
contracts; telemetry, per-attempt deadlines, bounded retries and lazily loaded fault injection
in the platform's interceptor chain; a browser emulation of the read cache with explicit
invalidation; stale search results, stay pages without reviews or availability, and booking
timeouts reconciled with the same idempotency key; the failure banner;
`/engineering/reliability/`; [ADR 0006](adr/0006-slis-slos-error-budgets.md) and
[reliability-scenarios.md](reliability-scenarios.md); Playwright and axe coverage for every
scenario. Contract changes: `MetricsService` on `ServiceContainer`, reliability schemas and
constants, `API_ROUTES.reliabilitySnapshot` for Phase 5.

## Phase 5 status

Local mode uses a NestJS API, Prisma migrations and deterministic Postgres inventory. Booking
and cancellation update inventory and search versions in one transaction. Redis stores versioned
search pages and stay details. The HTTP adapter keeps browser timings and API metrics separate.
The live integration suite covers search parity, competing bookings, booking-key replay,
cancellation, cache invalidation and API timing.

See [ADR 0004](adr/0004-transactional-reservations.md),
[ADR 0005](adr/0005-versioned-redis-read-cache.md) and the
[verification and workload instructions](benchmarks/README.md).

## Phase 6 status

GitHub Actions checks lint, types and unit tests, then builds and tests the demo under the
repository’s Pages path. A separate job starts Postgres and Redis, seeds the catalog, runs HTTP integration tests
and exercises reservations and reliability measurements in a local-mode browser build. Both
browser suites retain traces on failure.

The [project README](../README.md) documents both modes and the engineering dashboards. The
[benchmark write-up](benchmarks/README.md) records the workload, results and limits. The manual
Pages workflow publishes the static demo export when GitHub Actions is selected as the Pages source.
