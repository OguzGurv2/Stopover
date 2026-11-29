# Local API verification and search benchmark

The Phase 5 Windows run compared repeated dated searches with a warm Redis cache and with
the cache bypassed. Use the [local setup in the project README](../../README.md#local-full-stack)
to start PostgreSQL, Redis and NestJS. Run the commands below from the repository root against
a dedicated, seeded local stack with no competing booking or benchmark traffic.

## Phase 5 Windows results

On 29 November 2026, the run completed **4,000 measured requests** with HTTP 200 and the
expected cache header on every response. Each arm sent 1,000 requests over 10 HTTP/1.1
connections with pipelining set to 1. The second round reversed the order. The query was
Amsterdam for two guests, 20–22 December 2026, sorted by total price.
[Raw Phase 5 report](phase-5-windows.json)

| Round | Arm (run order) | Completed | p50 (ms) | Throughput (requests/s) |
| ----: | --------------- | --------: | -------: | ----------------------: |
|     1 | Warm cache      |     1,000 |       46 |                  197.63 |
|     1 | Cache bypass    |     1,000 |       97 |                   99.70 |
|     2 | Cache bypass    |     1,000 |       87 |                  110.74 |
|     2 | Warm cache      |     1,000 |       36 |                  248.14 |

Throughput is completed requests divided by measured arm duration. The report also records
p97.5 and p99 latency and the full autocannon summaries. The harness and API used commit
`2c792ef912868a840a873638579e0aac59811318` and the benchmark checkout was clean. Its recorded
runtime was Node 22.23.5 with autocannon 8.0.0 on Windows x64 (release 10.0.26200, AMD Ryzen 7
5800U, 16 logical CPUs). PostgreSQL and Redis ran in Docker on the same host as the API and
load generator. The source revision specifies `postgres:16-alpine` and `redis:7-alpine`.
[Raw provenance](phase-5-windows.json), [Compose configuration](../../compose.yaml)

## Reproduce the comparison

Use the project’s Node and pnpm versions and a running local API. The command builds the
shared contracts before invoking the pinned autocannon harness. In PowerShell, with the API
running from the same checkout:

```powershell
pnpm benchmark:search --url http://127.0.0.1:4000 --api-revision (git rev-parse HEAD)
```

In Bash, use `--api-revision "$(git rev-parse HEAD)"`. If the API runs from another checkout,
pass its commit explicitly. The report records the harness revision and whether its checkout
has local changes.

Defaults match the workload above, with check-in and check-out 21 and 23 days after the
current UTC date. To replay a report’s inputs, use `--destination`, `--check-in`,
`--check-out`, `--requests`, `--connections` and `--rounds`. Use bookable dates within
the API’s 180-day horizon. Keep each warm arm within the cache TTL.

The harness warms the cache and schema-checks probes outside the timed samples. It verifies
that the two arms return the same search page. Every measured warm response must have
`X-Stopover-Cache: hit`. The bypass arm sends `Cache-Control: no-cache` and expects
`X-Stopover-Cache: bypass`. A failure in the probes stops the run. If the measured counts,
status codes, cache headers or transport errors invalidate a sample, the command marks the
report invalid and exits nonzero. [Benchmark harness](../../scripts/benchmark-search.mjs)

The default output is `docs/benchmarks/search-<UTC-timestamp>.json`. Use
`--output <new-path>.json` to choose a different filename.

## Limitations

The results apply to one query on one Windows host with fixed concurrency and two short
rounds. They reflect steady warm-cache hits and explicit cache bypass over loopback. Cold
starts, mixed queries, concurrent writes, remote network costs and production traffic are
outside the workload. The API, client and containers shared host resources. Compose tags
identify the datastore major versions, and the report contains no image digests or patch
versions for those services.

## Live API tests

Set `STOPOVER_LIVE_API_URL` to the running API origin. The default Vitest run skips this
suite when the variable is unset.

```powershell
$env:STOPOVER_LIVE_API_URL = 'http://127.0.0.1:4000'
pnpm test:integration
Remove-Item Env:STOPOVER_LIVE_API_URL
```

The tests compare two HTTP search pages with the demo engine’s seeded output, race two
participants for the last unit, verify simultaneous same-key replay and changed-payload
rejection, and check cancellation and dated-search cache invalidation. Each run creates
anonymous reservations and cancels any that remain confirmed during cleanup. Cancelled rows
and associated idempotency records persist in the test database.
[Live API suite](../../apps/api/test/live.test.ts)
