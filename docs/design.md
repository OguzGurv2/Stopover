# Design

Stopover helps someone choose a short city stay and see what it will really cost. Two things
matter more than anything else on screen: the total price for the dates, and the terms for
getting that money back. Everything in the visual design is arranged around those two facts.

Tokens live in one file, [`packages/ui/src/theme.css`](../packages/ui/src/theme.css), as
Tailwind 4 theme variables. Tailwind's default palette, fonts, radii and shadows are reset there,
so a class like `bg-blue-500` does not exist and every colour on screen is one of ours.

## Type

**Atkinson Hyperlegible Next** sets headings, controls and body copy. Closely spaced, heavier
headings echo the wordmark. Regular text keeps the font’s deliberately distinct digits and
letterforms, which help with prices, dates and booking references. Prices use tabular figures.
The variable font is self-hosted with `next/font/local`. Its SIL Open Font License is in
`apps/web/src/app/fonts`.

## Colour

The [wordmark](../apps/web/public/stopover-wordmark.svg) supplies both brand colours. Deep blue
(`canal`, #075B83) marks buttons, links and focus on light surfaces, with 7.4:1 contrast on
white. Pale cyan (`brand-sky`, #ADE3EC) accents dark surfaces and selected city links. The
[favicon](../apps/web/src/app/icon.svg) uses the wordmark’s second “O”, including its blue crossbar.

`platform` (#EFF5F8) frames white surfaces. The main text is navy (`ink`, #10283A, 15.1:1 on
white). Secondary text is `slate` (#465E70, 6.8:1 on white). Pale cyan has 10.8:1 contrast on
navy.

Status colours carry meaning and nothing else, and always come with words or an icon:

| Token      | Hex     | Used for                                            |
| ---------- | ------- | --------------------------------------------------- |
| `positive` | #1B6B3E | Free cancellation, a confirmed reservation          |
| `caution`  | #7D4F00 | Non-refundable rates, a changed price, data at risk |
| `critical` | #A12A1F | Errors, sold-out rooms, the cancel action           |

Each has a corresponding background tint. Form control outlines use `control` (#687F91), which
has 3.8:1 contrast against the platform background.

## Engineering pages

The `/engineering` pages use the same shell, type and neutrals as the marketplace and read like
tooling: tables with tabular figures, a left rail of controls where the search page has its
filters, and panels that each name where their numbers come from ("Simulated", "Your demo
data").

**Decision readiness.** The verdict is an ink plate with a large heading and status stripe.
Surrounding panels stay quiet so the verdict stands out. On the ink plate the
status hues use lighter steps (`positive-on-ink` #5CBF7C and `caution-on-ink` #E3A33B, with
6.6:1 and 6.9:1 contrast on ink).

**Data colours.** The two arms of an experiment have their own tokens, used for chart marks and
legend swatches only, never for text or actions: `series-a` #2D6CB5 (enamel blue, control) and
`series-b` #C8611F (copper, treatment). They were validated as a categorical pair on paper with
the palette checks (lightness and chroma in band, colour-vision-deficiency ΔE 22.3, normal-vision
ΔE 28.7, both above 3:1). Blue against orange keeps them apart from `canal`, which means "you can
act on this", and from the status colours, which mean good or bad. A difference between arms is
drawn in ink: it belongs to neither.

**Reliability page.** The same structure: a header with a status aside (failure scenarios in
this browser), a left rail of controls (scenarios, workload), and one loud element, an ink
alert plate that names the most urgent thing about the objectives (paging, a ticket, a spent or
low budget, or all met). Its status stripe uses `critical-on-ink` (#F28B7D, 6.3:1 on ink) for
pages. Error budgets are meters whose fill is what remains, coloured by the status tokens and
always paired with the words ("74% left", "Overspent"). Source tags print the project's exact
source names (`measured-browser`, `simulated`, `measured-local-api`). While a failure scenario
is on, every other page carries a `caution-tint` band under the header that names the scenarios
and turns them off in one click; degraded states on the marketplace (earlier results, no
reviews, browse-only, an unanswered booking) are `caution` messages, not errors, because the
page still works.

Latency percentiles are drawn as an ordinal ramp in the enamel blue of `series-a`, lighter for
p50 and darker for p99: `latency-p50` #8FB0DB, `latency-p95` #2D6CB5, `latency-p99` #173A66,
validated with the dataviz ordinal checks on paper (monotone lightness, steps of at least 0.06,
light end 2.2:1). Single-series lines (error rate, budget left) are ink; reference lines (a
latency threshold, the error rate an objective allows) are 1 px `caution`; the steady-spend line
on the burn-down is 1 px slate. Incidents are `platform` bands numbered in time order, and alert
strips under the burn-down use `critical` for pages and `caution` for tickets.

**Charts.** Hand-written HTML and SVG, no chart library. Interval charts are dots on whiskers
with the value printed at the row end and an axis zoomed to the intervals (position, not length,
carries the value). The peeking chart uses a labelled log scale for p-values so the 0.05 line and
the values below it are readable. Lines are 2 px, gridlines 1 px and solid, end markers carry a
2 px paper ring. Every chart has a table view, and the p-value chart can be stepped through with a
range input.

## Imagery

A Lisbon street photograph establishes a real destination on the homepage. Two local WebP crops
frame the tram for desktop and mobile. [Photo credit](credits.md#homepage-photograph)

**Room photos** answer "what will the room be like". They are free Unsplash stock photos,
loaded from Unsplash's image CDN at the exact size and crop each frame needs (a custom
`next/image` loader writes the imgix parameters). They are honest about being stock: the site
disclaimer says so, every stay page says the photos show the kind of room and not the property,
and each photo is credited to its photographer with a link
([credits.md](credits.md)). A stay gets the same photos every time: its card photo is a bedroom or
living room that no other stay in the same city uses, its gallery adds a bathroom and, only if the
stay lists one, a kitchen, and each room type has its own bedroom photo.

**Facade drawings** show the building and its city. Each stay has an original SVG elevation drawn
from a per-city street style: stepped and bell gables in Amsterdam, zinc mansards and long iron
balconies in Paris, tiled fronts in Lisbon, shuttered ochre in Rome, concrete balconies with
awnings and a solar water heater in Athens. A seeded generator picks storeys, bays, colours,
doors and window states from the stay's id, so all 96 stays look different and always render the
same. The drawing never contradicts the listing: a stay with a balcony has balconies, a
step-free stay has a level entrance (others have steps), breakfast adds a café awning, hostels
have bikes outside, guesthouses have window boxes.

The drawings also sit under every photo. While a photo loads, the drawing is what you see; if the
image CDN cannot be reached (offline, blocked, an outage), the drawing stays and nothing looks
broken. On the stay page the drawing also appears in the gallery as "The building".

## Layout and density

Results are rows, not a grid of cards: a guest compares a dozen options, and a row holds name,
location, score, a few amenities, cancellation terms and the total side by side. The photo is
flush with the row's edge, so a result is one shape rather than a box inside a box. The total
sits alone in its own column at the size of a heading; the nightly average is never shown on its
own. Without dates there is no price at all, only "Add dates to see prices".

Spacing follows a 4 px grid. The homepage pairs the search heading with a city photograph and
places the search fields on a white card. City shortcuts reuse the normal search URL. The
marketplace is at most 80 rem wide, with a 15.5 rem filter rail on large screens. On phones the
filters fold behind a button and the form stacks.

Plates use a 5 px radius, controls 8 px and panels 16 px. Floating dialogs and suggestion lists
use a stronger shadow than hovered cards.

The review score is a small outlined plate with a bold number, next to a word
("Excellent") and the review count. Booked stays are drawn as tickets: the stay on the left, the
price on a stub separated by a perforation. That shape is reserved for things you have actually
booked.

## Icons

One hand-drawn set on a 24 px grid with a 1.75 px stroke and round joins, in the current text
colour. Icons support a label and never replace one; they are hidden from screen readers unless
they stand alone. No emoji.

## Motion

The homepage enters once with a short rise and a subtle photograph zoom. Cards and controls
respond to pointing and pressing. Reduced-motion preferences remove spatial movement and shorten
transitions.

## Words

Sentence case, plain verbs, specific numbers. Buttons say what happens ("Confirm reservation,
€412.00", "Cancel reservation", "Keep reservation"). Errors say what went wrong and what to do
next. The demo says plainly that it collects no name, email or card, and that its data is
fictional.

## Deliberately avoided

Scarcity badges, countdowns and testimonials would misrepresent the fictional inventory. The
interface shows actual demo availability, prices and cancellation terms.
