# Phase 5 local API verification

Start the Compose Postgres and Redis services, apply migrations, seed the catalog, and start the Nest API using the local mode setup in the [project README](../../README.md). Use a dedicated seeded local stack with no other booking or benchmark traffic. Run the commands from the repository root with the project's Node and pnpm versions.

## Live API tests

Set `STOPOVER_LIVE_API_URL` to the running API origin. The default Vitest run skips this suite when the variable is unset.

```powershell
$env:STOPOVER_LIVE_API_URL = 'http://127.0.0.1:4000'
pnpm test:integration
Remove-Item Env:STOPOVER_LIVE_API_URL
```

The tests compare two HTTP search pages with the demo engine's seeded output, race two participants for the last unit, verify simultaneous same-key replay and changed-payload rejection, and check cancellation and dated-search cache invalidation. They discover one-unit offers through search and verify inventory through availability. Each run creates anonymous reservations and cancels any that remain confirmed during cleanup. Cancelled rows and associated idempotency records persist in the test database.

## Search cache workload

The workload uses the pinned `autocannon` development dependency. The command builds the shared contracts before running the script.

```powershell
pnpm benchmark:search --url http://127.0.0.1:4000 --api-revision (git rev-parse HEAD)
```

`--api-revision` records the commit deployed to the API. Pass that revision explicitly if the server runs from another checkout. The script separately records the benchmark checkout commit and whether it has local changes, along with Node, autocannon and host information.

The default workload sends 1,000 GET requests per arm over 10 HTTP/1.1 connections, with two rounds and reversed arm order in the second round. The dated Amsterdam query requests two guests and sorts by total price. Dates default to 21 and 23 days after today's UTC date. Replay the query from a report with `--destination`, `--check-in`, `--check-out`, `--requests`, `--connections`, and `--rounds`, keeping the stay within the server's booking horizon. Cache expiry and competing booking writes can invalidate the warm-cache arm. Keep each arm within the search cache TTL.

Each pair starts with schema-checked probes that verify the cache mode and compare the returned pages. Measured cached responses must all report `X-Stopover-Cache: hit`. The uncached arm sends `Cache-Control: no-cache`, and each response must report `X-Stopover-Cache: bypass`. Probes and cache warming run outside the measured samples.

The default output is `docs/benchmarks/search-<UTC-timestamp>.json`. Override it with `--output docs/benchmarks/<filename>.json`. The report includes arm order, workload inputs, sent and completed requests, response and cache counts, throughput, p50/p97.5/p99 latency, and the full autocannon summaries. If measured counts, status codes, cache headers or transport errors invalidate the comparison, the report is marked invalid and the command exits nonzero.

The [Phase 5 Windows run](phase-5-windows.json) completed 4,000 dated searches over two rounds.
Median latency was 36–46 ms with the cache warm and 87–97 ms with the cache bypassed.
The load generator and API ran on the same Windows machine, with Postgres and Redis in Docker.
