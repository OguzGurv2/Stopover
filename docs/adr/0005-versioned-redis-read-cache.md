# ADR 0005 · Version cached search results by destination

## Context

Search results are reused across requests, but an old available-room count could survive a
booking. Redis expiry alone would leave stale results for the rest of the TTL.

## Decision

Cache canonical search pages for 60 seconds and stay details for five minutes. Stay details contain
catalog data and reviews. Availability is served separately and uncached.

Keep a search version per destination in PostgreSQL. Increment it in the same transaction that
creates or cancels a reservation. Dated search keys include the matching destination's version.
Searches that span destinations include the full version vector. A read already in progress can
populate an older key. Requests that start after the booking commits use the new version, and
expiry removes the older keys. Undated search results list catalog data and retain their keys.

Since the version is committed alongside the booking, cache invalidation succeeds even when Redis
is unavailable. The API serves reads normally if it cannot use Redis.

## Measurement

`X-Stopover-Cache` reports `hit`, `miss`, or `bypass`. The workload script uses
`Cache-Control: no-cache` for uncached requests and checks the response header before measuring.
The reliability dashboard reports these server observations separately from browser timings
and simulated history.
