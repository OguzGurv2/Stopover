# ADR 0003: Experiment analysis that does not overstate its conclusions

- Status: accepted
- Date: 2026-11-29

## Context

An experiment dashboard that prints "B wins, p = 0.03" invites three mistakes: reading it before
the planned sample (peeking), trusting it when the data are broken (lost exposures, double
counting, mixed sources), and treating significance as proof. The spec asks for conversion
rates, uplift, intervals and a two-proportion test, and for the assumptions behind them to be
stated. The owner fixed a frequentist, fixed-horizon design with the planned sample computed up
front.

## Decision

The analysis in `@stopover/experimentation` encodes the guard rails in code, not only in copy.

**Data.** Events are validated against the contract schema, deduplicated by `eventId` and
filtered to one source (`simulated`, `demo-interaction` and `local-api` are never mixed). The
unit is the participant: each participant's first exposure is their entry point, and only
behaviour at or after it counts. A participant exposed to two variants is excluded and counted;
so are exposures to unknown variants, events without an exposure, events before the run started
or after it stopped, and cancellations of reservations that did not count. Every event lands in
exactly one bucket and the buckets add up to what was received. (The simulator's own typed
output skips per-event schema validation for speed; a test validates a full simulated run.)

**Metrics.** Primary: reservation conversion per exposed participant. Secondary: stay-view
click-through. Guardrail: cancellation rate among participants who reserved, with a 2 pp
tolerance.

**Statistics.**

- Per-arm rate with a **Wilson score interval**: unlike the Wald interval it stays inside
  [0, 1] and keeps near-nominal coverage at small n and rates near 0 or 1.
- Difference with **Newcombe's hybrid score interval** (built from the two Wilson intervals):
  defined at 0 or 100 % conversion, where the Wald difference interval collapses.
- Relative uplift as p_B / p_A − 1, with a **Katz log interval**. Undefined, with the reason
  shown, when the control rate is 0; no interval when either arm has no conversions.
- **Pooled two-proportion z-test**, two-sided. Undefined when nobody or everybody converted.
  Because the test uses the pooled SE and the interval uses score limits, they can disagree right
  at the threshold; the analysis detects that and warns.
- **SRM**: chi-square goodness of fit of participants per variant against the configured
  weights, flagged at p < 0.001; not reported as a pass when expected counts are below 5.
- **Power and sample size** for the pooled test (Fleiss), per arm, for any split.
- Normal CDF and quantile accurate to about 1e-15; values cross-checked against SciPy 1.18 and
  statsmodels 0.15 (`packages/experimentation/reference/reference_values.py`).
- Nothing returns NaN or Infinity: undefined quantities carry a reason.

**Plan.** Baseline 4.0 %, minimum detectable effect 0.8 pp (20 % relative), α 0.05 two-sided,
power 80 %: 10 317 participants per variant. The MDE is large for a card redesign; it was chosen
so the in-browser simulator can reach the planned sample instantly. Detecting 5 % relative would
need about 154 000 per variant, which the dashboard's power table shows.

**Decision readiness.** Decision-ready only when every variant has reached its planned sample,
the experiment was not stopped early, the SRM check ran and passed, the primary test is defined,
and every arm expects at least 10 conversions and 10 non-conversions under the pooled rate.
Otherwise the result is shown with "Not decision-ready" and each failed condition in words. A
significant p-value before the planned sample is described as "not a finding". A significant
decision-ready result is described as evidence under the assumptions, not proof.

## Assumptions (shown on the dashboard)

- **Participant-level randomisation**: the participant is randomised, so the participant is
  the unit of analysis; counting events would overstate certainty.
- **Independence (SUTVA)**: one guest's variant does not affect another's outcome. Shared
  inventory weakens this slightly.
- **Fixed horizon**: the result is read once, at the planned sample. Repeated looks inflate the
  false-positive rate; the dashboard shows one run's p-value over time and the measured
  peek-and-stop rate of A/A runs. Sequential (always-valid) methods are future work.
- **Normal approximation**: valid with the success–failure condition above.
- **Novelty effects**: a two-week run cannot separate novelty from a lasting effect.
- **Multiple metrics**: only the primary metric decides; secondary and guardrail p-values are
  uncorrected and descriptive.
- **Post-treatment denominator**: the cancellation guardrail is conditioned on reserving,
  which the variant can change, so it is a warning signal rather than a randomised estimate.

## Consequences

- The verdict cannot be argued with by copy edits: it comes from tested code, and each reason
  is a tested string.
- The demo-interaction tab will practically never be decision-ready (one participant). That is
  correct and is said on the page; the simulated tab is where sample size and effects can be
  explored.
- Fixed-horizon results are slower to act on than sequential tests; that is the accepted
  trade-off for a design whose error rates are easy to explain.
