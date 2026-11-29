# ADR 0006: How SLIs, SLOs and error budgets are calculated

- Status: accepted
- Date: 2026-11-29

## Context

The spec asks for a dashboard that shows the difference between service-level indicators and
objectives, error budgets over a configurable objective and window, and failure scenarios with
degradation and recovery, without presenting demo numbers as production evidence. The owner
fixed the example objectives, which outcomes count as failures, the degradation policy, and
that browser-side work is Phase 4 while the API's own timings are Phase 5. ADR numbers 0004 and
0005 are reserved for Phase 5 (transactions, caching).

## Decision

All of the maths lives in `@stopover/domain` (`reliability/`), framework-free and tested, so the
browser and the API summarise their measurements with the same code.

**What is measured.** One record per call as the caller experienced it (`RequestRecord`):
operation, start, duration including retries and backoff, outcome, final error code, cache
status, attempts and the codes that were retried, active failure scenarios, and the source.
In the demo the platform's telemetry interceptor writes these (`source: 'measured-browser'`).
Retries happen inside a call, so a call that failed once and then succeeded is one good request
made with two attempts; `attempts / requests` shows the retry amplification separately.

**Classification** (`classifyOutcome`, owner decision after Phase 3):

| Outcome                                                                                                              | Counts as                                                                     |
| -------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------- |
| Resolved                                                                                                             | good                                                                          |
| `UNAVAILABLE`, `INTERNAL`, `TIMEOUT`                                                                                 | bad                                                                           |
| `NOT_AVAILABLE`, `RESERVATION_CONFLICT`, `PRICE_CHANGED`, `VALIDATION_FAILED`, `IDEMPOTENCY_KEY_REUSED`, `NOT_FOUND` | good: the service answered correctly; tracked separately as a business metric |
| Aborted by the caller                                                                                                | excluded: not a valid event                                                   |

A caller's abort (a newer query, leaving the page, stopping the workload) is excluded because
the service was never allowed to finish. A deadline is not an abort; it is `TIMEOUT`, which is
bad. Known weakness: a guest who leaves because a request was slow is excluded too; a stricter
SLI would count an abort after the latency threshold as bad.

**SLIs.** Both are ratios of good to valid events.

- Availability: good requests / valid requests.
- Latency: good requests finished within the threshold (≤ 400 ms search, ≤ 1 s reservations)
  / good requests. Failures are left out because the availability SLI already counts them: a
  fast error must not look fast, and a slow error must not count twice.
- No valid events means no SLI (shown as "no data"), never 100 %.

**Percentiles.** Nearest rank by default: the value at rank ⌈p·n/100⌉, which is always a latency
some request actually had. Linear interpolation (NumPy's default) is implemented for comparison.
Both are checked against NumPy 2.5.3 (`packages/domain/reference/percentile_reference.py`);
the one disagreement is deliberate: NumPy's `inverted_cdf` returns 8 for the 7th percentile of
1..100 because it computes 0.07 × 100 as 7.000000000000001, and we compute p·n first. Percentiles
are of good requests, matching the latency SLI. The simulated history reads them off its
log-normal model instead and labels them `model-quantile`.

**SLOs** (owner decision): search 99.5 % available and 95 % within 400 ms; reservations 99.9 %
and 99 % within 1 s; window 28 days. Target and window are editable on the dashboard. Stay
details and availability have SLIs and no objective, which is the SLI/SLO distinction in one
table. An objective is met when bad ≤ (1 − target) × valid, compared on counts so 995 of 1 000
meets 99.5 % despite binary floating point.

**Error budget.** Event-based: allowed bad = (1 − target) × valid; consumed = bad / allowed;
remaining = 1 − consumed, negative once overspent. Also expressed as time: (1 − target) × window
of total outage (3 h 21 min 36 s for 99.5 % over 28 days; 43 min 12 s for 99.9 % over 30 days)
and the outage time the bad events are equivalent to. The live budget uses the events seen so
far as its denominator, which is all a running system knows. The simulated burn-down uses the
whole window's traffic, which it knows because the history is complete, so the line only goes
down.

**Burn rate and alerts.** Burn rate = (bad / valid) / (1 − target): 1 spends exactly the budget
over the window. Alerts are the SRE Workbook's multi-window, multi-burn-rate rules, written as a
share of the budget spent within a long window, with a short window that must agree:

| Rule        | Severity | Budget share | Long window | Short window | Threshold, 30 d | Threshold, 28 d |
| ----------- | -------- | ------------ | ----------- | ------------ | --------------- | --------------- |
| Fast burn   | page     | 2 %          | 1 h         | 5 min        | 14.4×           | 13.44×          |
| Slow burn   | page     | 5 %          | 6 h         | 30 min       | 6×              | 5.6×            |
| Steady burn | ticket   | 10 %         | 3 days      | 6 h          | 1×              | 0.93×           |

Threshold = budget share × SLO window / long window, so it follows the window being evaluated;
the workbook's 14.4× is the 30-day case. The long window proves the spend is significant; the
short one that it is still happening, so an alert resets minutes after the fix.

**Compressed demo time.** Browser measurements cover minutes, so the dashboard evaluates them
with every window divided by 60: the fast-burn "hour" is the last minute, the 28-day window the
last 11 h 12 min. Thresholds do not change, because the SLO window and the rule windows shrink by
the same factor. Windows include the bucket they start in (5-second buckets), and a rule needs at
least 5 requests in each window, because with very little traffic one failure is an enormous
burn rate (1 bad of 3 is 67× a 99.5 % objective).

**Sources.** Every number carries `measured-browser`, `simulated` or `measured-local-api`, and
the dashboard never adds them together. The same `MetricsService.getReliabilitySnapshot` serves
all measured sources; the demo answers `measured-local-api` with `UNAVAILABLE`.

**Simulated history.** 28 days at 5-minute resolution for search and reservations, seeded:
Poisson traffic on a daily cycle, independent failures at a small baseline, log-normal latency,
four scripted incidents (a cache failover, slow writes after a deploy, a latency regression, a
short outage). Its job is to show budgets and alerts over a window a demo cannot fill. It also
shows a real effect: reservations have far less traffic than search, so their short windows
hold few requests and alerts flap; the alert log joins re-fires within a rule's short window
and counts them.

## Consequences

- The thresholds, budget and percentile rules are tested code; the dashboard renders them.
- Browser measurements time an in-page backend with simulated latency: real measurements of a
  simulation, useful for seeing the maths and the failure handling, useless as benchmarks. The
  dashboard and the docs say so, and demo windows and synthetic workloads do not establish
  production reliability.
- Event-based budgets weight busy hours more than quiet ones; a time-slice SLI (good minutes /
  minutes) would not. Chosen because it matches how requests are experienced.
- No circuit breaker, retry budget or adaptive concurrency: during an outage every call still
  makes three attempts. Future work, with the API's own measurements in Phase 5.
