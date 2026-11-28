# ADR 0001: Separate public demo mode from local full-stack mode

- Status: accepted
- Date: 2026-11-28

## Context

The project must be publicly demonstrable from a static host (GitHub Pages or Vercel static) with no
backend, database, serverless functions, paid APIs or credentials. It must also demonstrate real
backend engineering: PostgreSQL transactions and constraints, idempotency, Redis caching, timing
instrumentation and structured logs. A hosted backend would add cost, secrets and an attack surface
to a portfolio project; a demo that only works locally would not be seen by reviewers.

## Decision

Run the same frontend in two modes selected at build time by `NEXT_PUBLIC_STOPOVER_MODE`:

- **demo** (default): a static export whose services are implemented in the browser by a demo
  adapter that calls `@stopover/domain` directly, with the committed synthetic catalog and IndexedDB
  for reservations and events.
- **local**: an HTTP adapter calling a NestJS API backed by PostgreSQL (Prisma) and Redis, started
  with Docker Compose. It is never deployed.

Both adapters implement the same service interfaces from `@stopover/contracts` and share business
rules from `@stopover/domain`. Availability and prices are derived by pure functions from a fixed
seed, so both modes show the same numbers for the same dates.

## Consequences

- One UI, one set of contracts and one rule set, verified by running the same adapter tests against
  both implementations (Phase 5).
- The demo's concurrency and idempotency handling is an emulation inside one browser profile. It is
  labelled as such and makes no claim to database-grade guarantees; the real guarantees, and the
  tests for them, live in the local API.
- Measurements are labelled by source: `simulated`, `measured-browser` or `measured-local-api`.
  Browser timings against an in-process mock are not presented as service benchmarks.
- Two adapters must be kept in step. Shared schemas, the HTTP route table in contracts and
  schema-checked responses keep that cost low.
- The static export rules out server-side rendering per request; dynamic data is fetched client-side
  after a useful pre-rendered first paint.
