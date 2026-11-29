# Architecture

Status: Phase 5 (local backend). Sections marked _planned_ describe the agreed design for later
phases.

## Module map

```
apps/web                 Next.js App Router, static export. Routes are thin; features own logic.
  src/app/               routes: /, /stays/[id]/, /stays/[id]/book/, /trips/,
                         /engineering/, /engineering/experiments/, /engineering/reliability/
  src/features/marketplace   search, results, stay details, photos and facade drawings
  src/features/reservations  booking review and confirmation, trips, cancellation
  src/features/experiments   experiments dashboard, simulator UI, engineering index
  src/features/reliability   SLO dashboard, failure-scenario controls, browser workload
  src/platform/          config, service container + interceptor seam (telemetry,
                         deadlines and retries, fault injection), demo adapter with its
                         read cache, IndexedDB stores, HTTP adapter, metrics service, participant id,
                         event tracking, experiment context and feature flags
  src/lib/               formatting (money, dates) and the route table
apps/api                 NestJS + Prisma + Redis. Local only, never deployed.
packages/contracts       zod schemas, inferred types, service interfaces, errors, HTTP routes
packages/domain          pure business logic: dates, money, pricing, derived inventory,
                         availability, search, reservation rules, seeded PRNG, reliability
                         maths (percentiles, SLIs, SLOs, error budgets, burn-rate alerts,
                         request summaries, simulated history)
packages/experimentation assignment, flag config and evaluation, exposure ids, event analysis,
                         statistics, decision readiness, seeded simulator
packages/ui              design tokens and accessible primitives
fixtures                 seeded catalog generator + committed JSON catalog
```

Dependency direction is one way: `contracts ← domain ← experimentation`, and the apps depend on
packages, never the reverse. The marketplace never imports the experiments feature: it reads its
flag through `@/platform`, and the dashboard reads the same platform services. `fixtures` depends on `contracts` and `domain` (for the PRNG).
ESLint blocks deep imports (`@stopover/<pkg>/<path>`); everything goes through package entry points.

## The two modes

|                     | Demo (public)                                                       | Local (full stack)                                        |
| ------------------- | ------------------------------------------------------------------- | --------------------------------------------------------- |
| Frontend            | Static files from `next build` (`output: 'export'`)                 | Same build, or `next dev`                                 |
| Services            | In-browser demo adapter calling `@stopover/domain`                  | HTTP adapter → NestJS API                                 |
| Catalog             | `@stopover/fixtures` JSON bundled into the app                      | Seeded into PostgreSQL from the same JSON                 |
| Inventory and rates | Derived per night by `deriveNightlyInventory` / `deriveNightlyRate` | Same functions, materialised into rows by the seed script |
| Reservations        | IndexedDB overlay that reduces derived inventory                    | Rows written in a transaction with a unit check           |
| Idempotency         | Emulated in IndexedDB (documented as an emulation)                  | Unique idempotency table in the same transaction          |
| Events              | IndexedDB, `source: 'demo-interaction'` or `'simulated'`            | PostgreSQL, `source: 'local-api'`                         |
| Selected by         | `NEXT_PUBLIC_STOPOVER_MODE=demo` (default)                          | `NEXT_PUBLIC_STOPOVER_MODE=local` + `NEXT_PUBLIC_API_URL` |

Rationale: [ADR 0001](adr/0001-demo-and-local-modes.md).

## Adapter pattern

UI code depends only on the interfaces in `@stopover/contracts`:

- `MarketplaceService`: `searchStays`, `getStay`, `checkAvailability`
- `ReservationService`: `createReservation(input, { idempotencyKey, signal })`, `cancelReservation`, `listReservations`
- `EventService`: `track`, `list`
- `ExperimentService`: `listExperiments`, `getExperimentStatus`, `setExperimentStatus`
- `MetricsService`: `getReliabilitySnapshot({ source, from, to, bucketMs })`, `clearMeasurements`

`ServiceContainer` groups them; the web app provides one container through React context, chosen
once at start-up from the mode. Both adapters must:

1. accept an optional `AbortSignal` on every call and stop work when it fires;
2. reject only with `ServiceError` (codes in `ERROR_CODES`), never a raw `Error`;
3. return data that passes the response schemas (adapter tests assert this).

The HTTP mapping (`API_ROUTES`, `HTTP_HEADER`) also lives in contracts so the HTTP adapter and the
NestJS controllers cannot drift. Errors travel as `{ error: { code, message, details?, requestId? } }`.

Deadlines and retries live in the platform's interceptor chain, so both adapters get them (see
Reliability below).

## Demo adapter (Phase 2)

`createPlatform()` picks the adapter from `NEXT_PUBLIC_STOPOVER_MODE` once per page load and routes
every service method through one interceptor chain (`wrapContainer`); Phase 4 filled it (see
Reliability below) without touching features or adapter contracts.

The demo container is a thin facade. Each call goes through a runner that adds a small,
deterministic **simulated** latency (labelled as such in code), composes the caller's
`AbortSignal` with a per-operation deadline (`TIMEOUT`), rejects with the caller's `AbortError` on
cancellation and normalises everything else to `ServiceError`. The work itself lives in
`platform/demo/implementation.ts`, fetched as one lazy chunk (domain logic + search catalog, about
15 KB gzip) on the first call. Reviews are a second chunk (about 18 KB gzip) that only `getStay`
requests. A failed chunk download becomes `UNAVAILABLE` and is retried on the next call.

Reservations, idempotency keys and events are stored in IndexedDB (`idb`), with an in-memory
fallback when IndexedDB is missing or refuses to open; the Trips page says when data will not
survive a reload. Idempotency is **emulated**: a known key with the same payload replays the stored
reservation, with a different payload it is `IDEMPOTENCY_KEY_REUSED`; a preflight check applies
every business rule, then one read-write transaction re-checks the key and availability and writes
the reservation and the key together, reporting `RESERVATION_CONFLICT` if the unit went in
between. IndexedDB serialises overlapping read-write transactions, so this is atomic across tabs
of one browser profile, and that is all it is: no server, no isolation between users, no
durability. The guarantees that matter are in the local API.

Static facts (names, descriptions, rooms, amenities) are pre-rendered at build time for all 96
stays; availability, prices and reviews are fetched in the browser. The home page pre-renders the
default results (no dates, so nothing can go stale) and a plain GET form, so it works without
JavaScript.

## Bundles

Measured from `next build` (`.next/diagnostics/route-bundle-stats.json`, every first-load chunk
gzipped at level 9). Phase 3 figures re-measured from the Phase 3 commit with the same method.

| Route                       | First-load JS (raw) | gzip   | Phase 3 gzip | Change  |
| --------------------------- | ------------------- | ------ | ------------ | ------- |
| `/`                         | 712 KB              | 215 KB | 212 KB       | +3.5 KB |
| `/stays/[id]/`              | 701 KB              | 211 KB | 208 KB       | +3.3 KB |
| `/stays/[id]/book/`         | 691 KB              | 208 KB | 205 KB       | +3.4 KB |
| `/trips/`                   | 684 KB              | 206 KB | 203 KB       | +2.9 KB |
| `/engineering/experiments/` | 712 KB              | 215 KB | 212 KB       | +2.9 KB |
| `/engineering/reliability/` | 697 KB              | 210 KB | (new)        |         |
| `/engineering/`             | 608 KB              | 182 KB | 179 KB       | +2.9 KB |

About 130 KB gzip of every route is React and the Next.js runtime, and 32 KB is zod (the contracts
define their types as zod schemas, and the UI uses contract helpers). The rest is route code,
including `next/image` and the photo list on pages that show photos. Routes import their page component directly rather than through the feature's `index.ts`:
a barrel that re-exported every page attached all pages' client components to every route.

Phase 3 adds about 2 KB gzip to `/`: flag evaluation, the hash and exposure logging. The
analysis, statistics, simulator and charts load only with `/engineering/experiments/`
(checked by searching the first-load chunks of each route for strings unique to them). Two
changes keep it that way: the web package declares itself free of import side effects apart
from CSS (`"sideEffects": ["*.css"]`), so routes that import the platform barrel without using
flags drop the flag code, and the flag config does not import the experiment definitions.

Phase 4 adds 2.9 KB gzip to every route: the telemetry interceptor and its memory ring, the
deadline and retry interceptor, the fault-injection gate (one cached localStorage read), the
per-call context and call policies, the demo's read cache, and the banner gate. Marketplace
routes add 0.4 to 0.6 KB more for their degraded states (stale results with their age, reviews
and availability notices, the unanswered-booking state). That is over the 3 KB aimed for on `/`
and the stay page by about half a kilobyte. What stays out of every page: the reliability zod
schemas (plain constants live in `reliability-constants.ts` and `fault-scenarios.ts`), the
fault injector and its configuration, the banner itself, the metrics service and
`summariseRequests`, the IndexedDB telemetry store and the dashboard.

### Phase 7 chart controls

Compared with Phase 6 (`290ebb9`) using Node 22.23.5, Next.js 16.4.6 and the same `/Stopover`
static demo build, the marketplace routes and engineering index have identical first-load JS
sizes. The chart changes add 364 gzip bytes to Experiments and 325 gzip bytes to Reliability.

| Route                       | Phase 6 gzip (bytes) | Phase 7 gzip (bytes) |
| --------------------------- | -------------------- | -------------------- |
| `/`                         | 215,358              | 215,358              |
| `/engineering/`             | 181,807              | 181,807              |
| `/engineering/experiments/` | 215,023              | 215,387              |
| `/engineering/reliability/` | 209,805              | 210,130              |

Each dashboard's slider label appears only in that dashboard's first-load chunks. The
[feature boundaries ADR](adr/0007-feature-boundaries.md) records how the dashboards share the
chart controls within the web application.

## Experimentation (Phase 3)

```mermaid
flowchart LR
  CFG["Static config<br/>experiments + flags"] --> EXP["ExperimentService<br/>demo: config + IndexedDB start/stop"]
  EXP --> CTX["Experiment context<br/>(loads on first flag read)"]
  PID["Participant id<br/>(localStorage)"] --> FLAG
  CTX --> FLAG["useFeatureFlag('search-card')<br/>evaluateFlag: hash → bucket → variant"]
  FLAG --> CARDS["Search results render A or B"]
  CARDS -->|"cards on screen"| EXPO["experiment_exposure<br/>deterministic eventId"]
  EXPO --> EV[("Event store<br/>dedupe by eventId")]
  UI["search, stay view,<br/>reserve, cancel"] --> EV
  EV -->|"source: demo-interaction"| AN["analyseExperiment"]
  SIM["Seeded simulator<br/>source: simulated"] --> AN2["analyseExperiment"]
  AN --> DASH["/engineering/experiments/<br/>Your demo interactions"]
  AN2 --> DASH2["/engineering/experiments/<br/>Simulated participants"]
```

- **Assignment** ([ADR 0002](adr/0002-deterministic-assignment.md)): MurmurHash3 x86-32 over
  UTF-8 of `salt:key:participant`, an allocation bucket and an independent variant bucket in
  [0, 10 000). Pure and synchronous, identical in browsers and Node.
- **Flags**: one static config in `@stopover/experimentation` (`FEATURE_FLAGS`), kept in a
  module apart from the experiment definitions so pages that read a flag do not ship the
  definitions' texts. Anything other than a clean enrolment serves the default (the control) and
  logs no exposure, including a failure to load experiments.
- **Experiment service (demo)**: definitions from the static config; start and stop are
  overrides in the IndexedDB `experimentStatus` store (schema version 2), stored in this browser
  only. Its own lazy chunk: reading a flag never downloads the stay catalog. Stop then start
  begins a new run.
- **Exposure**: logged after a list with at least one card in the assigned design is on screen.
  The event id is derived from participant, experiment, variant and run start, so repeats across
  renders and reloads are deduplicated by the store.
- **Analysis** ([ADR 0003](adr/0003-honest-experiment-analysis.md)): participant-level, first
  exposure as entry point, every event accounted for, Wilson / Newcombe / Katz intervals, pooled
  z-test, SRM, power, guardrail and a fixed-horizon decision-readiness verdict.
- **Simulator**: draws participant ids from its seed and assigns them with the real hash, emits
  `source: 'simulated'` events, and can inject lost exposures (SRM), duplicate deliveries and
  crossovers. A 21 000-visitor run (about 75 000 events) takes about 190–290 ms to simulate,
  analyse and render in desktop Chrome on the development machine (measured-browser, six seeds;
  slower devices take longer), so the dashboard recomputes once the controls have been still for
  160 ms.
- **Local mode**: the API stores overrides and events in PostgreSQL;
  flags and analysis come from the same package.

## Reliability (Phase 4)

```mermaid
flowchart LR
  F["Feature<br/>(search, stay, booking)"] --> T["Telemetry<br/>one record per call"]
  T --> R["Resilience<br/>deadline per attempt,<br/>≤ 2 retries, full jitter"]
  R --> X["Fault injection<br/>(lazy, only while on)"]
  X --> A["Adapter<br/>demo: cache → runner → domain"]
  T -->|"memory ring,<br/>batched"| DB[("IndexedDB<br/>stopover-telemetry")]
  DB --> M["MetricsService<br/>summariseRequests"]
  M --> D["/engineering/reliability/"]
  LS[("localStorage<br/>stopover.faults")] -.->|"storage event,<br/>every tab"| X
  LS -.-> B["Banner on every page"]
```

- **Chain** (`platform/container.ts`, outermost first): telemetry times the call as the caller
  sees it, retries included; resilience gives every attempt its own deadline (2.5 s reads, 4 s
  reservations) composed with the caller's signal and retries `TIMEOUT` and `UNAVAILABLE` at
  most twice with full-jitter backoff, only for reads and for reservation creation (whose
  arguments, and so idempotency key, are unchanged); fault injection runs innermost, once per
  attempt, so injected failures meet the same deadlines and retries as real ones. Events,
  experiments and metrics pass through untouched. Policies: `platform/operations.ts`.
- **Per-call context**: one mutable object per logical call (attempts, retried codes, active
  scenarios, cache hint and status), shared by the interceptors and handed to the adapter on
  the options object under a symbol. Like request and response headers, it stays out of the
  contracts.
- **Telemetry**: a push onto a 2 000-record memory ring per call; batches go to IndexedDB
  (`stopover-telemetry`, capped at 5 000, oldest dropped) a second later, through a chunk
  loaded on the first write. Measured overhead in Node 22 under Vitest on the development
  machine: about 2 µs per call for telemetry, 12 µs for the whole chain (mostly the deadline
  timer and abort controller per attempt), against simulated call latencies of 120 to 380 ms.
- **Read cache** (`platform/demo/cache.ts`, a browser emulation of the API's Redis cache):
  search pages (60 s) and stay details (5 min) in the demo backend, behind the platform's
  deadlines; a hit costs 30 ms of simulated latency instead of the full time. A reservation or
  cancellation deletes the cached search pages whose dates overlap it, in this tab and, over a
  BroadcastChannel, in the others (as an API would publish invalidations to every instance).
  Availability is never cached.
- **Fault injection**: settings in localStorage so every tab hears changes; the gate on every
  page is one cached read; the injector is a separate chunk loaded only while a scenario is on.
  Scenarios and their expected effects: [reliability-scenarios.md](reliability-scenarios.md).
- **Degradation in the features**: stale search results with their age on a system failure
  (`marketplace/search/last-good.ts`, memory plus sessionStorage); stay pages without reviews,
  or browse-only without availability; booking timeouts reconciled with the same idempotency
  key. Each recovers on the next successful request.
- **Metrics**: both adapters expose `MetricsService`; `measured-browser` is summarised from
  telemetry by `summariseRequests` in a lazy chunk. In local mode, `GET /v1/metrics/reliability`
  uses the same summariser on up to 50,000 recent, in-process API request records. These
  measurements reset when the API restarts. Structured HTTP logs include a request ID and timing.
- **Maths and definitions**: [ADR 0006](adr/0006-slis-slos-error-budgets.md).

## Third-party request: room photos

Room photos are Unsplash stock images requested from `images.unsplash.com` at runtime (hotlinked
under the Unsplash License, credited in [credits.md](credits.md)). This is the demo's only request
to another host. The demo stays backend-free: if the CDN is unreachable each photo falls back to
the stay's facade drawing, which is part of the page, so nothing breaks offline. Automated tests
never depend on the CDN: Playwright blocks it by default, and swaps in labelled, locally generated
stand-ins when a test needs to check framing.

## Data flow: search

```mermaid
flowchart LR
  URL["URL query string"] -->|parseSearchParams| Q["SearchQuery (validated)"]
  Q --> UI["features/marketplace"]
  UI -->|MarketplaceService.searchStays| C{"Service container"}
  C -->|demo| DA["Demo adapter"]
  C -->|local| HA["HTTP adapter"]
  HA -->|"GET /v1/stays?…"| API["NestJS API"]
  API --> R[("Redis cache")]
  API --> PG[("PostgreSQL")]
  DA --> D["@stopover/domain searchStays"]
  API -.->|same rules| D
  D --> F["Catalog JSON (fixtures)"]
  D --> INV["Derived inventory + rates"]
  DA --> IDB[("IndexedDB reservation overlay")]
  IDB --> D
  D --> P["SearchResultPage {items, total, nextCursor}"]
  P --> UI
  UI -->|serializeSearchQuery| URL
```

### Search semantics (`@stopover/domain` `searchStays`)

1. Validate the query (`searchQuerySchema`) and, if dates are present, the date rules relative to an
   injected `today` (no past check-in, at most 30 nights, check-out within 180 days).
2. Filter: every word of the destination text appears in city, country, neighbourhood or name
   (accent- and case-insensitive); minimum rating; all requested amenities; a room type that sleeps
   the party.
3. With dates: the room must have a free unit on every night (derived units minus confirmed
   reservations). The cheapest such room is the offer; its `priceStay()` total drives price filters
   and price sorts. Without dates there is no offer and price filters/sorts are rejected.
4. Sort into a total order: one integer key per sort (e.g. `-recommendedScore`, `totalCents`),
   ties broken by id.
5. Keyset pagination: the opaque cursor encodes the last `(key, id)` plus a fingerprint of the
   query; the next page starts strictly after it. A cursor from another query is rejected.
   Results that become unavailable between pages drop out without shifting the rest.

"Recommended" is the review average shrunk toward 7.5 by review count (a Bayesian average). There is
no paid placement or hidden boost.

### Pricing

`priceStay()` is the only price calculation: nightly rates + cleaning fee, then tax on that sum
(rounded once, half up), in integer EUR cents. `PriceBreakdown.totalCents` is what the guest pays.
Reservations carry `expectedTotalCents`; a mismatch is rejected with `PRICE_CHANGED` (the details
carry the new breakdown) rather than charged. The guest confirms the new total, which is a new
booking attempt with a new idempotency key.

### Derived inventory

The catalog stores room types with a `baseInventory` and `baseRateCents`. Per night, units and rates
are a pure function of `(INVENTORY_SEED, roomTypeId, date)`: busier and dearer at weekends and in
summer, with hashed per-night noise. Any date window exists in both modes without storing it. Demo
reservations are an overlay subtracted per night; the API materialises rows for a window and
decrements them transactionally.

## How internal packages are consumed

Each package exports two ways from one `exports` map:

```json
".": {
  "@stopover/source": "./src/index.ts",
  "types": "./dist/index.d.ts",
  "default": "./dist/index.js"
}
```

- **Typecheck, lint, tests** resolve the custom `@stopover/source` condition (set in
  `tsconfig.base.json` `customConditions` and in `vitest.config.ts`), so they read TypeScript source
  directly and need no prior build.
- **Next.js and NestJS** use the default conditions and get `dist/` (ESM + `.d.ts`, emitted by
  `tsc`). `pnpm build` runs package builds first in topological order; `dev:web`/`dev:api` build
  packages before starting. NestJS 12 is ESM-only, so ESM-only packages suffice; no dual CJS build.
- Relative imports inside packages use `.js` extensions so the same source is valid under `NodeNext`
  (API, packages) and `Bundler` (web) resolution.

Trade-off: package edits during `next dev` need `pnpm --filter <pkg> dev` (tsc watch) to be picked
up. Accepted to keep both frameworks on plain compiled JavaScript with no framework-specific
transpilation of workspace sources.

## Error model

| Code                     | HTTP | Meaning                                                          | Retry?                |
| ------------------------ | ---- | ---------------------------------------------------------------- | --------------------- |
| `VALIDATION_FAILED`      | 400  | Schema or business rule failed; `details.issues[]` lists fields  | No                    |
| `NOT_FOUND`              | 404  | Unknown id (also used for another participant's reservation)     | No                    |
| `NOT_AVAILABLE`          | 409  | Not free on every night when checked                             | No                    |
| `RESERVATION_CONFLICT`   | 409  | Lost a race between check and commit                             | No                    |
| `PRICE_CHANGED`          | 409  | Total differs from `expectedTotalCents`; details carry new price | No (confirm, new key) |
| `IDEMPOTENCY_KEY_REUSED` | 422  | Same key, different payload                                      | No                    |
| `TIMEOUT`                | 504  | Deadline exceeded                                                | Idempotent calls only |
| `UNAVAILABLE`            | 503  | Service or dependency down                                       | Idempotent calls only |
| `INTERNAL`               | 500  | Unexpected                                                       | No                    |
