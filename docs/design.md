# Design

Stopover helps someone choose a short city stay and see what it will really cost. Two things
matter more than anything else on screen: the total price for the dates, and the terms for
getting that money back. Everything in the visual design is arranged around those two facts.

Tokens live in one file, [`packages/ui/src/theme.css`](../packages/ui/src/theme.css), as
Tailwind 4 theme variables. Tailwind's default palette, fonts, radii and shadows are reset there,
so a class like `bg-blue-500` does not exist and every colour on screen is one of ours.

## Type

**Barlow Condensed (semibold)** sets property names, page headings and totals. It is a
grotesque drawn after highway and transit signage: narrow, upright, readable at a distance. That
suits a product named after a stop on a journey, and it is practical. Long names such as
"Lantern Residences" fit a results column on a phone, and a total like €1,284.50 can be large
without pushing the layout around.

**Atkinson Hyperlegible Next** sets everything else. It was designed for low-vision readers,
and its letterforms are deliberately unambiguous: the zero is slashed, I, l and 1 differ, and
so do 6, 8 and B. On a page made of prices, dates and booking references, that is a functional
choice rather than a style.

The two faces are clearly different (condensed against normal width), so one never looks like a
mistake for the other. The scale is a classical progression: 12, 14, 16, 18, 21, 24, 30, 40 and
48 px. Prices in tables use tabular figures so columns line up. Body text sits at 16 px with a
1.5 line height and lines stay under about 70 characters.

Both fonts are self-hosted through `next/font/local` from files in `apps/web/src/app/fonts`
(SIL Open Font License, licences next to the files). No request goes to a font service.

Not used: all-caps labels, letter-spaced eyebrows above headings, monospace for data, italic
accents in headlines.

## Colour

The neutrals have a slight green cast, like weathered enamel station signs. The page background
(`platform`, #EDF1F0) is a cool grey; content sits on white (`paper`). Text is `ink` (#15262B,
15.6:1 on white), secondary text is `slate` (#4B5D62, 6.9:1).

There is one brand colour, `canal` (#0B5F6E, 7.3:1 on white). It marks things you can act on:
buttons, links, the focus ring, the selected state. A deep blue-green was chosen because blue is
the default of the whole travel category and the facade drawings and room photos are warm, so a
cool action colour stays easy to find among them.

Status colours carry meaning and nothing else, and always come with words or an icon:

| Token      | Hex     | Used for                                            |
| ---------- | ------- | --------------------------------------------------- |
| `positive` | #1B6B3E | Free cancellation, a confirmed reservation          |
| `caution`  | #7D4F00 | Non-refundable rates, a changed price, data at risk |
| `critical` | #A12A1F | Errors, sold-out rooms, the cancel action           |

Each has a tint for backgrounds; text on its tint is above 5.5:1. Form control outlines use
`control` (#74878B), which keeps 3.3:1 against both backgrounds as WCAG 1.4.11 asks.

## Engineering pages

The `/engineering` pages use the same shell, type and neutrals as the marketplace and read like
tooling: tables with tabular figures, a left rail of controls where the search page has its
filters, and panels that each name where their numbers come from ("Simulated", "Your demo
data").

**One loud element.** The decision-readiness verdict is an ink plate, the same ink as the
disclaimer bar, with the verdict set in the signage face and a status stripe. Everything else on
the experiments page is quiet so that "Not decision-ready" cannot be missed. On the ink plate the
status hues use lighter steps (`positive-on-ink` #5CBF7C, `caution-on-ink` #E3A33B, 6.8:1 and
7.1:1), because the light-surface steps fall to about 2.3:1 there.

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
low budget, or all met). Its status stripe uses `critical-on-ink` (#F28B7D, 6.5:1 on ink) for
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

Two kinds of picture, each with one job.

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

Spacing follows a 4 px grid. Content is at most 72 rem wide, with a 15.5 rem filter rail on
large screens; on phones the filters fold behind a button and the form stacks. Every touch target
is at least 24 px, most are 44 px.

Radii follow hierarchy: 3 px for plates (badges, the review score), 6 px for controls, 10 px
for panels. Nothing has a shadow except things that float above the page (dialogs, the
suggestion list).

The review score is a small outlined plate with the number in the signage face, next to a word
("Excellent") and the review count. Booked stays are drawn as tickets: the stay on the left, the
price on a stub separated by a perforation. That shape is reserved for things you have actually
booked.

## Icons

One hand-drawn set on a 24 px grid with a 1.75 px stroke and round joins, in the current text
colour. Icons support a label and never replace one; they are hidden from screen readers unless
they stand alone. No emoji.

## Motion

None that plays by itself. The only transitions are colour changes on hover and focus. Reduced
motion turns even those off.

## Words

Sentence case, plain verbs, specific numbers. Buttons say what happens ("Confirm reservation,
€412.00", "Cancel reservation", "Keep reservation"). Errors say what went wrong and what to do
next. The demo says plainly that it collects no name, email or card, and that its data is
fictional.

## Deliberately avoided

Gradient or blob backgrounds, glass effects, glows and drop shadows on cards, a marketing hero
with a slogan, rows of three feature cards, centred everything, emoji, scarcity or urgency
badges ("only 1 left"), countdowns, fake testimonials, and the blue-and-yellow of the best-known
booking site.
