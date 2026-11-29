import AxeBuilder from '@axe-core/playwright';
import type { Page } from '@playwright/test';
import { expect, test, TREATMENT_PARTICIPANT, useStandInPhotos } from './fixtures';
import { setFaults, stayDates } from './helpers';

const TAGS = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'];

async function expectNoViolations(page: Page) {
  const { violations } = await new AxeBuilder({ page }).withTags(TAGS).analyze();
  const summary = violations.map((v) => ({
    id: v.id,
    impact: v.impact,
    targets: v.nodes.map((n) => n.target.join(' ')).slice(0, 5),
  }));
  expect(summary).toEqual([]);
}

const { checkIn, checkOut } = stayDates(28, 3);

// Check the pages with their photos present (stand-ins of the real size, no network).
test.beforeEach(async ({ page }) => {
  await useStandInPhotos(page);
});

test('search page without dates', async ({ page }) => {
  await page.goto('./');
  await expect(page.getByRole('list', { name: 'Search results' })).toBeVisible();
  await expectNoViolations(page);
});

test('search page with dates and an open suggestion list', async ({ page }) => {
  await page.goto(`./?q=Paris&checkin=${checkIn}&checkout=${checkOut}`);
  await expect(
    page.getByRole('list', { name: 'Search results' }).getByRole('article').first(),
  ).toContainText('total');
  await expectNoViolations(page);
  await page.getByRole('combobox', { name: 'Destination' }).fill('a');
  await expect(page.getByRole('listbox')).toBeVisible();
  await expectNoViolations(page);
});

test('stay details with prices and reviews', async ({ page }) => {
  await page.goto(`./stays/rom-002/?checkin=${checkIn}&checkout=${checkOut}`);
  await expect(page.getByText(/rooms? available\./)).toBeVisible();
  await page.getByRole('heading', { name: 'Guest reviews' }).scrollIntoViewIfNeeded();
  await expect(page.getByText(/newest first/)).toBeVisible();
  await expectNoViolations(page);
});

test('booking review, confirmation, trips and the cancel dialog', async ({ page }) => {
  await page.goto(`./stays/ath-006/?checkin=${checkIn}&checkout=${checkOut}`);
  await page
    .getByRole('link', { name: /^Reserve / })
    .first()
    .click();
  await expect(page.getByRole('button', { name: /Confirm reservation, €/ })).toBeVisible();
  await expectNoViolations(page);
  await page.getByRole('button', { name: /Confirm reservation, €/ }).click();
  await expect(page.getByRole('heading', { name: 'Reserved' })).toBeVisible();
  await expectNoViolations(page);
  await page.getByRole('link', { name: 'View your trips' }).click();
  await expect(page.getByRole('region', { name: /Upcoming/ })).toBeVisible();
  await expectNoViolations(page);
  await page
    .getByRole('button', { name: /^Cancel reservation at / })
    .first()
    .click();
  await expect(page.getByRole('dialog')).toBeVisible();
  await expectNoViolations(page);
});

test('engineering index', async ({ page }) => {
  await page.goto('./engineering/');
  await expect(page.getByRole('heading', { level: 1, name: 'Engineering' })).toBeVisible();
  await expectNoViolations(page);
});

test('experiments dashboard: simulated run, SRM state and the stop dialog', async ({ page }) => {
  await page.goto('./engineering/experiments/');
  await expect(page.getByText('Across 400 simulated A/A runs')).toBeVisible();
  await page.getByText('Show every look').click();
  await expectNoViolations(page);
  await page.getByLabel('B exposures lost').fill('8');
  await expect(page.getByText('Mismatch', { exact: true })).toBeVisible();
  await expectNoViolations(page);
  await page.getByRole('button', { name: 'Stop experiment' }).click();
  await expect(page.getByRole('dialog')).toBeVisible();
  await expectNoViolations(page);
});

test.describe('experiments dashboard with demo data', () => {
  test.use({ participant: TREATMENT_PARTICIPANT });

  test('your demo interactions tab, empty and after an exposure', async ({ page }) => {
    await page.goto('./engineering/experiments/#your-data');
    await expect(page.getByText('No exposed participants yet')).toBeVisible();
    await expectNoViolations(page);
    await page.goto('./');
    await expect(
      page.getByRole('list', { name: 'Search results' }).getByRole('article').first(),
    ).toHaveAttribute('data-variant', 'total-first');
    await expectNoViolations(page);
    await page.goto('./engineering/experiments/#your-data');
    await expect(page.getByRole('region', { name: 'Funnel after exposure' })).toBeVisible();
    await expectNoViolations(page);
  });
});

test.describe('reliability', () => {
  test('dashboard: measured after a workload, with a scenario on, then simulated and local API', async ({
    page,
  }) => {
    test.setTimeout(90_000);
    await page.goto('./engineering/reliability/');
    await expect(page.getByRole('heading', { name: 'Nothing measured yet' })).toBeVisible();
    await expectNoViolations(page);

    await page.getByRole('button', { name: /Full outage/ }).click();
    await page.getByLabel('Requests', { exact: true }).fill('40');
    await page.getByLabel('Duration', { exact: true }).fill('5');
    await page.getByRole('button', { name: 'Start workload' }).click();
    await expect(page.getByText(/^Finished: 40 of 40 done/)).toBeVisible({ timeout: 30_000 });
    await expect(page.getByRole('heading', { name: /^Paging: / })).toBeVisible({ timeout: 10_000 });
    // Open every disclosure so their tables are checked too.
    for (const summary of await page.locator('summary').all()) await summary.click();
    await expectNoViolations(page);

    await page.getByRole('tab', { name: /Simulated/ }).click();
    await expect(page.getByRole('heading', { name: 'Error budget burn-down' })).toBeVisible();
    for (const summary of await page.locator('summary').all()) await summary.click();
    await expectNoViolations(page);

    await page.getByRole('tab', { name: /Local API/ }).click();
    await expect(page.getByText(/^Measurements from the local API/)).toBeVisible();
    await expectNoViolations(page);
  });

  test('marketplace with the failure banner, stale results and a stay without reviews', async ({
    page,
  }) => {
    await page.goto(`./?q=Paris&checkin=${checkIn}&checkout=${checkOut}`);
    await expect(
      page.getByRole('list', { name: 'Search results' }).getByRole('article').first(),
    ).toContainText('total');
    await setFaults(page, { outage: { enabled: true } });
    await page.reload();
    await expect(page.getByText(/^Showing results from/)).toBeVisible({ timeout: 15_000 });
    await expectNoViolations(page);

    await setFaults(page, { partial: { enabled: true, reviewsRate: 1, availabilityRate: 1 } });
    await page.goto(`./stays/rom-002/?checkin=${checkIn}&checkout=${checkOut}`);
    await expect(page.getByText(/^Browse only/)).toBeVisible({ timeout: 15_000 });
    await page.getByRole('heading', { name: 'Guest reviews' }).scrollIntoViewIfNeeded();
    await expect(page.getByText('Reviews are unavailable right now')).toBeVisible({
      timeout: 15_000,
    });
    await expectNoViolations(page);
  });
});
