# ADR 0004 · Reserve inventory in PostgreSQL

## Context

The browser demo can make one tab's booking flow feel real, but concurrent guests need a shared
inventory. A stay spans several nights, so reserving only some of them would leave unsellable
inventory and an unusable trip.

## Decision

Store one row per room type and night with a database constraint that prevents availability from
falling below zero. Seed inventory from the same deterministic functions used by the demo and
fill missing dates on startup. Domain code calculates the quote and cancellation policy.

A booking decrements each night in date order in one transaction. If any night is unavailable,
the transaction rolls back. The idempotency key and booking are written in that transaction.
An identical retry returns the first successful booking. Reusing the key for a different request
returns `IDEMPOTENCY_KEY_REUSED`. A different total returns `PRICE_CHANGED` with the updated quote
so the guest can confirm it before reserving.

Cancellation releases the rooms once and records the refund in the same transaction. Repeating
the request returns the current cancelled trip, which makes it safe to retry after a timeout.

## Consequences

The integration suite races competing writes against Postgres. The loopback-only development API
uses anonymous participant IDs for trip lookup.
