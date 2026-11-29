# Reliability scenarios

How to break the demo on purpose and what should happen. Everything here runs in your
browser; nothing reaches another visitor.

## Running a scenario

1. Open `/engineering/reliability/` and stay on **Measured in this browser**.
2. Switch on a scenario (or a preset) in the left column. The setting is saved in this
   browser's localStorage and applies at once to every tab of the site: open the marketplace in
   another tab and it shows a **Failure simulation on** banner with a **Turn off** button.
3. Use the marketplace in that tab, or press **Start workload** on the dashboard. The workload
   sends requests through the same services at an even rate (60 % search, 20 % stay details,
   15 % availability, 5 % bookings that are cancelled straight away, under an anonymous workload
   id that never appears in your trips). It is measured in your browser against the simulated
   backend: not a benchmark.
4. Watch the SLO cards, the plate at the top (it names the most urgent problem) and the charts.
   The dashboard refreshes every 2 seconds and includes measurements from every tab.
5. Turn the scenario off (dashboard, or the banner). The next requests succeed and every page
   returns to normal without a reload; pages showing a degraded state offer a button to try again.

The scenarios only touch the marketplace and reservation services. Events, experiment settings
and metrics are left alone, so the dashboards keep working during an outage, as monitoring
should. Random draws (jitter and every rate) come from the seed shown under the scenarios, one
draw per decision in call order, so the same sequence of calls fails the same way.

Deadlines are per attempt: 2.5 s for reads, 4 s for reservations. Reads and reservation creation
are retried at most twice on `TIMEOUT` or `UNAVAILABLE` with full-jitter backoff (up to 400 ms,
then up to 800 ms); reservation retries carry the same idempotency key. Nothing else is retried.

## The scenarios

### Slower responses

- **Simulates**: every call waits an extra delay (default 600 ± 200 ms) before it is sent, like
  a congested network or an overloaded backend.
- **The marketplace**: everything works, slowly. Loading states and skeletons stay up longer.
  A delay beyond a deadline turns into timeouts (see below).
- **On the dashboard**: p50, p95 and p99 rise past the 400 ms line; the latency objectives go
  "Not met" and burn while availability stays at 100 %. That is the point of having two SLIs.
- **Recovery**: the next request is fast again.

### Cache misses

- **Simulates**: a cold or failing cache. Search pages and stay details skip the emulated
  server-side cache, so every read pays the full backend time (220 ms for search instead of
  30 ms) and nothing is stored.
- **The marketplace**: no visible change apart from speed.
- **On the dashboard**: the cache-hit column drops to 0 % and records show `bypass`; p50 rises
  more than p99, because hits were the fast half.
- **Recovery**: the cache starts empty, so the first requests after turning it off are misses
  while it warms up. The cache keeps search pages for 60 s and stay details for 5 minutes, and a
  reservation or cancellation removes the search pages whose dates overlap it, in every tab.

### Backend unavailable

- **Simulates**: a full outage. Every marketplace and reservation call fails with
  `UNAVAILABLE` after 30 ms, three times per call because of the retries.
- **The marketplace**: search shows the last results this tab received for the same search,
  with their age ("Showing results from 3 minutes ago") and a button to try live search again;
  without earlier results it shows the error with a retry. The home page without a search
  still shows the stays pre-rendered at build time. Stay pages go browse-only (below) and lose
  their reviews. Booking says the reservation was not confirmed and that trying again is safe.
- **On the dashboard**: availability falls, the error-rate chart jumps, the budget is spent
  within seconds and the plate pages for a fast or slow burn (fast once the outage fills most of
  the compressed hour). Tries per request goes to 3: a retry storm in miniature.
- **Recovery**: turn it off and press the try-again buttons, or just keep browsing.

### Partial failure

- **Simulates**: two dependencies failing while search works: reviews (behind stay details)
  and availability, each at its own rate (default 100 %).
- **The marketplace**: stay pages render without reviews and say "Reviews are unavailable right
  now; the rest of this page works without them". When availability fails the page becomes
  "Browse only": every room is still described, but prices and Reserve buttons wait for a live
  availability check.
- **On the dashboard**: stay details and availability show failures; search does not. At rates
  below 100 %, compare tries per request with the error rate: with up to three attempts, 50 %
  failing attempts become about 12.5 % failing requests, which is what retries are for.
- **Recovery**: "Load reviews again" and "Check availability again".

### Request timeouts

- **Simulates**: calls that get no answer before their deadline, at a rate (default 30 %), for
  reads, booking, or both. A read is lost on the way in. A reservation reaches the backend and
  is saved, and only its answer is lost: the case idempotency keys exist for.
- **The marketplace**: reads at low rates mostly recover through retries, slowly (each lost
  attempt costs its full deadline). For booking at 100 % (the **Booking timeouts** preset): after
  three attempts of 4 seconds the page says "No answer yet: your reservation may be saved" and
  explains that checking again sends the same request. Turn the scenario off and press **Check
  and finish reservation**: the same idempotency key returns the reservation saved by the first
  attempt, the confirmation says "Confirmed after a timeout", and Trips lists exactly one.
- **On the dashboard**: timeouts count as bad, raise the timeout column and the tail latency.
- **Recovery**: as above; workload bookings left confirmed by a timeout are cancelled at the end
  of the run.

### Reservation conflicts

- **Simulates**: losing the race for the last unit at a rate (default 50 %), before the backend
  is reached.
- **The marketplace**: "Someone else reserved the last unit of this room…" with a link to other
  rooms or dates. Nothing is reserved and nothing is retried.
- **On the dashboard**: **Reservation failures by code** counts `RESERVATION_CONFLICT`, but the
  reservations availability SLI stays at 100 %: a conflict is a correct answer, not an outage.
- **Recovery**: the next attempt (with a new key, because it is a new booking attempt) succeeds.

## Presets

| Preset               | Switches on                                      | Shows                                     |
| -------------------- | ------------------------------------------------ | ----------------------------------------- |
| Peak-hour slowdown   | Slower responses (450 ± 150 ms) and cache misses | Latency objectives burn; nothing fails    |
| Dependency brown-out | Partial failure: reviews 60 %, availability 40 % | Retries hiding some failures, not all     |
| Full outage          | Backend unavailable                              | Stale results, browse-only, fast burn     |
| Booking timeouts     | Request timeouts, booking, 100 %                 | Idempotent reconciliation, no duplicate   |
| Sold-out rush        | Reservation conflicts, 50 %                      | Business failures that do not burn budget |

## The simulated 28 days

The **Simulated 28 days** tab is generated in the browser from seed 2811 and is never mixed with
measurements. It exists because a few minutes of browsing cannot show a 28-day budget burning
down. It contains four scripted incidents: a 40-minute cache failover (search fast-burn page),
30 hours of slow writes after a deploy (reservations slow-burn pages and a ticket; at night,
when a short window holds few requests, alerts flap and noise can even trip the fast-burn rule), a 9-hour latency regression (search latency slow-burn page, no fast
burn) and an 8-minute reservations outage (fast-burn page within 5 minutes). Reservations end
the window with about a tenth of their budget left.

## What to remember

Demo windows and synthetic workloads do not establish production reliability. Browser
measurements time a backend that runs inside the page with simulated latency, and time is
compressed 60 times so burn-rate windows fit a demo. The first search of a session can be slow
for a real reason: it downloads the catalog chunk.
