# Architecture

Status: initial (Phase 1). Sections marked _planned_ describe the agreed design for later phases.

## Module map

```
apps/web                 Next.js App Router, static export. Routes are thin; features own logic.
  src/features/*         marketplace · reservations · experiments · reliability   (planned)
  src/platform/          config, service container, adapters, telemetry, storage    (config only)
apps/api                 NestJS + Prisma + Redis. Local only, never deployed.       (health only)
packages/contracts       zod schemas, inferred types, service interfaces, errors, HTTP routes
packages/domain          pure business logic: dates, money, pricing, derived inventory,
                         availability, search, reservation rules, seeded PRNG
packages/experimentation assignment, flags, exposure dedupe, funnels, statistics   (planned)
packages/ui              accessible primitives on the design tokens                  (planned)
fixtures                 seeded catalog generator + committed JSON catalog
```

Dependency direction is one way: `contracts ← domain ← experimentation`, and the apps depend on
packages, never the reverse. `fixtures` depends on `contracts` and `domain` (for the PRNG).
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

`ServiceContainer` groups them; the web app provides one container through React context, chosen
once at start-up from the mode. Both adapters must:

1. accept an optional `AbortSignal` on every call and stop work when it fires;
2. reject only with `ServiceError` (codes in `ERROR_CODES`), never a raw `Error`;
3. return data that passes the response schemas (adapter tests assert this).

The HTTP mapping (`API_ROUTES`, `HTTP_HEADER`) also lives in contracts so the HTTP adapter and the
NestJS controllers cannot drift. Errors travel as `{ error: { code, message, details?, requestId? } }`.

Retries (_planned, platform layer_): at most 2, exponential backoff with jitter, only for reads and
for `createReservation` with the same idempotency key, only on `TIMEOUT` / `UNAVAILABLE`.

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
