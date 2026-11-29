# ADR 0007: Feature boundaries in a single web application

- Status: accepted
- Date: 2026-11-29

## Context

Stopover has a marketplace and two engineering dashboards. They share navigation, design tokens,
and service contracts, while each dashboard has its own data sources and interactions. The same
static export must run on a file host and connect to the local API when built in local mode.

## Decision

Keep one Next.js application with a shared shell and feature modules for search, stays, booking,
trips, experiments, and reliability. Route entry points import their page modules directly.
Keep simulator and dashboard code on its own routes, and load service adapters through the
platform. The dashboards share a chart resize hook and native slider control, with each feature
owning its data, scale, and text description.

## Consequences

Both modes use the same navigation and UI, and the public demo can be deployed as one static
artifact. Features ship on the same release cadence. If an independently deployed consumer
needs a dashboard widget later, evaluate a Web Component with its own build at that point.
