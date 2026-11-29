import type { Page } from '@playwright/test';
import { expect, test, useStandInPhotos } from './fixtures';
import { setFaults, stayDates } from './helpers';

/**
 * Review screenshots for the reliability work, at the three reference widths. Skipped unless
 * SCREENSHOT_DIR is set:  SCREENSHOT_DIR=/tmp/screens pnpm test:e2e screenshots-phase4
 */
const dir = process.env.SCREENSHOT_DIR;
const WIDTHS = [360, 768, 1280] as const;

test.describe.configure({ mode: 'serial' });
test.skip(!dir, 'SCREENSHOT_DIR not set');
test.setTimeout(150_000);

async function shot(page: Page, name: string, width: number) {
  await page.evaluate(() => document.fonts.ready);
  await page.screenshot({ path: `${dir}/${name}-${width}.png`, fullPage: true });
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
  await page.waitForTimeout(2_500); // one more poll of the snapshot
}

for (const width of WIDTHS) {
  test(`reliability screens at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: width === 360 ? 780 : 900 });
    await useStandInPhotos(page);
    const { checkIn, checkOut } = stayDates(30, 3);

    await page.goto('./engineering/');
    await expect(page.getByRole('link', { name: 'Reliability' })).toBeVisible();

    await page.goto('./engineering/reliability/');
    await expect(page.getByText(/Measured in this browser/).first()).toBeVisible();
    await runWorkload(page, 240, 24);
    await expect(page.getByText(/All four objectives met|objectives met/)).toBeVisible();
    await shot(page, '20-reliability-healthy', width);

    await page.getByRole('button', { name: /Full outage/ }).click();
    await runWorkload(page, 80, 6);
    await expect(page.getByRole('heading', { name: /^Paging: / })).toBeVisible();
    await shot(page, '21-reliability-outage', width);
    await page.getByRole('button', { name: 'Turn all off' }).first().click();

    await page.getByRole('tab', { name: /Simulated/ }).click();
    await expect(page.getByRole('heading', { name: 'Error budget burn-down' })).toBeVisible();
    await shot(page, '22-reliability-simulated', width);

    // A search that worked, then an outage: the page falls back to the earlier results.
    await page.goto(`./?q=Lisbon&checkin=${checkIn}&checkout=${checkOut}`);
    await expect(
      page.getByRole('list', { name: 'Search results' }).getByRole('article').first(),
    ).toContainText('total');
    await setFaults(page, { outage: { enabled: true } });
    await page.reload();
    await expect(page.getByText(/^Showing results from/)).toBeVisible({ timeout: 15_000 });
    await shot(page, '23-search-banner-stale', width);

    await setFaults(page, { partial: { enabled: true, reviewsRate: 1, availabilityRate: 0 } });
    await page.goto(`./stays/lis-002/?checkin=${checkIn}&checkout=${checkOut}`);
    await expect(page.getByText(/rooms? available\./)).toBeVisible();
    await page.getByRole('heading', { name: 'Guest reviews' }).scrollIntoViewIfNeeded();
    await expect(page.getByText('Reviews are unavailable right now')).toBeVisible({
      timeout: 15_000,
    });
    await shot(page, '24-stay-without-reviews', width);
  });
}
