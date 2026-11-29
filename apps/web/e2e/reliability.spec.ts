import type { Page } from '@playwright/test';
import { expect, test } from './fixtures';
import { setFaults, stayDates } from './helpers';

/**
 * Failure scenarios against the static export: each one degrades the marketplace the way it
 * should, and everything recovers once the scenario is switched off, without a reload.
 */

const banner = (page: Page) => page.getByRole('region', { name: 'Failure simulation' });

async function turnOffFromBanner(page: Page) {
  await banner(page).getByRole('button', { name: 'Turn off' }).click();
  await expect(banner(page)).toHaveCount(0);
}

async function runWorkload(page: Page, requests: number, seconds: number) {
  await page.getByLabel('Requests', { exact: true }).fill(String(requests));
  await page.getByLabel('Duration', { exact: true }).fill(String(seconds));
  await page.getByRole('button', { name: /Start workload|Run again/ }).click();
  await expect(
    page.getByText(new RegExp(`^Finished: ${requests} of ${requests} done`)),
  ).toBeVisible({
    timeout: (seconds + 30) * 1_000,
  });
}

test('the workload fills the dashboard with measurements from this browser', async ({ page }) => {
  await page.goto('./engineering/reliability/');
  await expect(page.getByRole('heading', { name: 'Nothing measured yet' })).toBeVisible();
  await runWorkload(page, 60, 5);
  // Which plate shows depends on real timings (the first search also downloads the catalog
  // chunk and may be slow), so only check that the objectives were evaluated.
  await expect(page.getByRole('heading', { name: 'Nothing measured yet' })).toHaveCount(0, {
    timeout: 10_000,
  });
  await expect(page.getByRole('region', { name: 'Search objectives' })).toContainText(
    /of \d+ valid requests succeeded/,
  );
  const searchRow = page
    .getByRole('region', { name: 'Services' })
    .getByRole('row', { name: /^Search/ });
  // Requests is the first cell after the row header.
  await expect(searchRow.getByRole('cell').first()).not.toHaveText('0');
  await expect(
    page.getByText('Measured in your browser against the simulated backend.'),
  ).toBeVisible();
  // Every panel names its source.
  expect(await page.getByText('measured-browser', { exact: true }).count()).toBeGreaterThan(4);
});

test('a scenario switched on in the dashboard puts a banner on the marketplace in another tab', async ({
  page,
}) => {
  const marketplace = await page.context().newPage();
  await marketplace.goto('./');
  await expect(marketplace.getByRole('heading', { name: 'Find a short stay' })).toBeVisible();
  await expect(banner(marketplace)).toHaveCount(0);

  await page.goto('./engineering/reliability/');
  await page.getByRole('checkbox', { name: 'Backend unavailable' }).check();
  await expect(banner(marketplace)).toContainText('Failure simulation on: backend unavailable.');

  await turnOffFromBanner(marketplace);
  await expect(
    page.getByRole('complementary', { name: 'Failure scenarios in this browser' }),
  ).toContainText('Off');
  await expect(page.getByRole('checkbox', { name: 'Backend unavailable' })).not.toBeChecked();
});

test('outage: search shows the earlier results with their age, then recovers without a reload', async ({
  page,
}) => {
  const { checkIn, checkOut } = stayDates(30, 3);
  await page.goto(`./?q=Lisbon&checkin=${checkIn}&checkout=${checkOut}`);
  const results = page.getByRole('list', { name: 'Search results' }).getByRole('article');
  await expect(results.first()).toContainText('total');
  const count = await results.count();

  await setFaults(page, { outage: { enabled: true } });
  await page.reload();
  await expect(banner(page)).toBeVisible();
  await expect(
    page.getByText(/^Showing results from (less than a minute|1 minute) ago$/),
  ).toBeVisible({
    timeout: 15_000,
  });
  await expect(page.getByText(/Live search is failing/)).toBeVisible();
  await expect(results).toHaveCount(count);

  await turnOffFromBanner(page);
  await page.getByRole('button', { name: 'Try live search again' }).click();
  await expect(page.getByText(/^Showing results from/)).toHaveCount(0);
  await expect(page.getByRole('heading', { name: /stays in Lisbon/ })).toBeVisible();
});

test('outage without earlier results: the error says so and retry works once it is over', async ({
  page,
}) => {
  await page.goto('./');
  await setFaults(page, { outage: { enabled: true } });
  await page.goto('./?q=Vienna');
  const alert = page.getByRole('alert').filter({ hasText: 'Stays could not be loaded' });
  await expect(alert).toContainText('simulated outage', { timeout: 15_000 });
  await turnOffFromBanner(page);
  await alert.getByRole('button', { name: 'Try again' }).click();
  await expect(page.getByRole('heading', { name: /stays in Vienna/ })).toBeVisible();
});

test('partial failure: the stay page renders without reviews, then goes browse-only, then recovers', async ({
  page,
}) => {
  const { checkIn, checkOut } = stayDates(28, 2);
  const url = `./stays/rom-002/?checkin=${checkIn}&checkout=${checkOut}`;
  await page.goto('./');
  await setFaults(page, { partial: { enabled: true, reviewsRate: 1, availabilityRate: 0 } });
  await page.goto(url);
  await expect(page.getByText(/rooms? available\./)).toBeVisible();
  await page.getByRole('heading', { name: 'Guest reviews' }).scrollIntoViewIfNeeded();
  await expect(page.getByText('Reviews are unavailable right now')).toBeVisible({
    timeout: 15_000,
  });
  await expect(page.getByText(/The rest of this page works without them/)).toBeVisible();
  await expect(page.getByRole('link', { name: /^Reserve / }).first()).toBeVisible();

  await setFaults(page, { partial: { enabled: true, reviewsRate: 0, availabilityRate: 1 } });
  await page.reload();
  await expect(page.getByText("Browse only: availability can't be checked right now")).toBeVisible({
    timeout: 15_000,
  });
  await expect(page.getByRole('link', { name: /^Reserve / })).toHaveCount(0);
  await expect(page.getByRole('heading', { name: 'Rooms and prices' })).toBeVisible();

  await turnOffFromBanner(page);
  await page.getByRole('button', { name: 'Check availability again' }).click();
  await expect(page.getByText(/rooms? available\./)).toBeVisible();
  await expect(page.getByRole('link', { name: /^Reserve / }).first()).toBeVisible();
});

test('booking timeout: the reservation is reconciled with the same key and never duplicated', async ({
  page,
}) => {
  test.setTimeout(90_000);
  const { checkIn, checkOut } = stayDates(40, 2);
  await page.goto(`./stays/ath-006/?checkin=${checkIn}&checkout=${checkOut}`);
  await page
    .getByRole('link', { name: /^Reserve / })
    .first()
    .click();
  const confirm = page.getByRole('button', { name: /Confirm reservation, €/ });
  await expect(confirm).toBeVisible();

  await setFaults(page, { timeout: { enabled: true, rate: 1, scope: 'booking' } });
  await expect(banner(page)).toBeVisible();
  await confirm.click();
  // Three attempts of 4 seconds each, plus backoff.
  await expect(page.getByText('No answer yet: your reservation may be saved')).toBeVisible({
    timeout: 30_000,
  });
  await expect(page.getByText(/you end up with one reservation, never two/)).toBeVisible();

  await turnOffFromBanner(page);
  await page.getByRole('button', { name: 'Check and finish reservation' }).click();
  await expect(page.getByRole('heading', { name: 'Reserved' })).toBeVisible();
  await expect(page.getByText('Confirmed after a timeout')).toBeVisible();

  await page.getByRole('link', { name: 'View your trips' }).click();
  const upcoming = page.getByRole('region', { name: /Upcoming/ });
  await expect(upcoming.getByRole('article')).toHaveCount(1);
});

test('forced reservation conflict: explained, not retried, nothing booked; booking works after', async ({
  page,
}) => {
  const { checkIn, checkOut } = stayDates(44, 2);
  await page.goto(`./stays/vie-004/?checkin=${checkIn}&checkout=${checkOut}`);
  await page
    .getByRole('link', { name: /^Reserve / })
    .first()
    .click();
  await expect(page.getByRole('button', { name: /Confirm reservation, €/ })).toBeVisible();

  await setFaults(page, { conflict: { enabled: true, rate: 1 } });
  await page.getByRole('button', { name: /Confirm reservation, €/ }).click();
  await expect(
    page.getByRole('alert').filter({ hasText: 'The room could not be reserved' }),
  ).toContainText('Someone else reserved the last unit');

  await turnOffFromBanner(page);
  await page.getByRole('link', { name: 'Choose another room or other dates' }).click();
  await page
    .getByRole('link', { name: /^Reserve / })
    .first()
    .click();
  await page.getByRole('button', { name: /Confirm reservation, €/ }).click();
  await expect(page.getByRole('heading', { name: 'Reserved' })).toBeVisible();
  await page.getByRole('link', { name: 'View your trips' }).click();
  await expect(page.getByRole('region', { name: /Upcoming/ }).getByRole('article')).toHaveCount(1);
});

test('slower responses burn the latency objective, not the availability one', async ({ page }) => {
  await page.goto('./engineering/reliability/');
  await page.getByRole('button', { name: /Peak-hour slowdown/ }).click();
  await runWorkload(page, 40, 5);
  const search = page.getByRole('region', { name: 'Search objectives' });
  await expect(search.getByRole('article', { name: /Latency/ })).toContainText('Not met', {
    timeout: 10_000,
  });
  await expect(search.getByRole('article', { name: 'Availability objective' })).toContainText(
    'Met',
  );
  // Every read missed the cache on purpose: the cache-hit cell (sixth) reads 0%.
  const searchRow = page
    .getByRole('region', { name: 'Services' })
    .getByRole('row', { name: /^Search/ });
  await expect(searchRow.getByRole('cell').nth(5)).toHaveText('0%');
});

test('the simulated history and the local API source are labelled and never mixed in', async ({
  page,
}) => {
  await page.goto('./engineering/reliability/#simulated');
  await expect(page.getByRole('heading', { name: 'Error budget burn-down' })).toBeVisible();
  await expect(page.getByText(/Simulated: seed \d+, 28 days/)).toBeVisible();
  await expect(page.getByText(/Nothing here was measured/)).toBeVisible();
  await expect(page.getByRole('table', { name: /Burn-rate alerts/ })).toContainText(
    'Fast burn, page',
  );
  await page.getByRole('tab', { name: /Local API/ }).click();
  // The contract's own answer, not just the page's copy.
  await expect(
    page.getByText(/^Measurements from the local API are available in local mode/),
  ).toBeVisible();
});
