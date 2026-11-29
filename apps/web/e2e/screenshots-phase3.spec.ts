import type { Page } from '@playwright/test';
import { expect, test, TREATMENT_PARTICIPANT, useStandInPhotos } from './fixtures';
import { stayDates } from './helpers';

/**
 * Review screenshots for the experiments work, at the three reference widths. Skipped unless
 * SCREENSHOT_DIR is set:  SCREENSHOT_DIR=/tmp/screens pnpm test:e2e screenshots-phase3
 * The participant is one the experiment assigns to B, so the search page shows the
 * total-first cards.
 */
const dir = process.env.SCREENSHOT_DIR;
const WIDTHS = [360, 768, 1280] as const;

test.describe.configure({ mode: 'serial' });
test.skip(!dir, 'SCREENSHOT_DIR not set');
test.use({ participant: TREATMENT_PARTICIPANT });

async function shot(page: Page, name: string, width: number) {
  await page.evaluate(() => document.fonts.ready);
  await page.waitForLoadState('networkidle');
  await page.screenshot({ path: `${dir}/${name}-${width}.png`, fullPage: true });
}

for (const width of WIDTHS) {
  test(`experiment screens at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: width === 360 ? 780 : 900 });
    await useStandInPhotos(page);
    const { checkIn, checkOut } = stayDates(30, 3);

    await page.goto('./engineering/');
    await expect(page.getByRole('heading', { level: 1, name: 'Engineering' })).toBeVisible();
    await shot(page, '10-engineering-index', width);

    await page.goto('./engineering/experiments/');
    await expect(page.getByText('Across 400 simulated A/A runs')).toBeVisible();
    await shot(page, '11-experiments-simulated', width);

    await page.getByLabel('B exposures lost').fill('8');
    await expect(page.getByText('Mismatch', { exact: true })).toBeVisible();
    await page.waitForTimeout(300);
    await shot(page, '12-experiments-srm', width);

    await page.goto(`./?q=Lisbon&checkin=${checkIn}&checkout=${checkOut}`);
    const card = page.getByRole('list', { name: 'Search results' }).getByRole('article').first();
    await expect(card).toHaveAttribute('data-variant', 'total-first');
    await expect(card).toContainText('Total for 3 nights');
    await page.evaluate(async () => {
      for (let y = 0; y < document.body.scrollHeight; y += 600) {
        window.scrollTo(0, y);
        await new Promise((r) => setTimeout(r, 60));
      }
      window.scrollTo(0, 0);
    });
    await shot(page, '13-search-variant-b', width);

    await card.getByRole('link').click();
    await page
      .getByRole('link', { name: /^Reserve / })
      .first()
      .click();
    await page.getByRole('button', { name: /Confirm reservation, €/ }).click();
    await expect(page.getByRole('heading', { name: 'Reserved' })).toBeVisible();

    await page.goto('./engineering/experiments/#your-data');
    await expect(page.getByRole('region', { name: 'Funnel after exposure' })).toBeVisible();
    await shot(page, '14-experiments-demo-data', width);
  });
}
