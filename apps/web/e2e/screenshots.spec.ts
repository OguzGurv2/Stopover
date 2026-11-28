import type { Page } from '@playwright/test';
import { expect, test, useStandInPhotos } from './fixtures';
import { singleUnitStay, stayDates } from './helpers';

/**
 * Review screenshots at the three reference widths. Skipped unless SCREENSHOT_DIR is set:
 *   SCREENSHOT_DIR=/tmp/screens pnpm test:e2e screenshots
 * Room photos are replaced by labelled stand-ins of the requested size (tests never depend on
 * the CDN); SCREENSHOT_PHOTOS=blocked shows the fallback drawings instead.
 */
const dir = process.env.SCREENSHOT_DIR;
const WIDTHS = [360, 768, 1280] as const;

test.describe.configure({ mode: 'serial' });
test.skip(!dir, 'SCREENSHOT_DIR not set');

async function shot(page: Page, name: string, width: number) {
  await page.evaluate(() => document.fonts.ready);
  // Scroll through once so lazy images load, then return to the top.
  await page.evaluate(async () => {
    for (let y = 0; y < document.body.scrollHeight; y += 600) {
      window.scrollTo(0, y);
      await new Promise((r) => setTimeout(r, 60));
    }
    window.scrollTo(0, 0);
  });
  await page.waitForLoadState('networkidle');
  await page.screenshot({ path: `${dir}/${name}-${width}.png`, fullPage: true });
}

for (const width of WIDTHS) {
  test(`screens at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: width === 360 ? 780 : 900 });
    if (process.env.SCREENSHOT_PHOTOS !== 'blocked') await useStandInPhotos(page);
    const { checkIn, checkOut } = stayDates(30, 3);

    await page.goto('./');
    await expect(page.getByRole('list', { name: 'Search results' })).toBeVisible();
    await shot(page, '01-search-no-dates', width);

    await page.goto(`./?q=Lisbon&checkin=${checkIn}&checkout=${checkOut}`);
    await expect(
      page.getByRole('list', { name: 'Search results' }).getByRole('article').first(),
    ).toContainText('total');
    await shot(page, '02-search-with-dates', width);

    await page.goto(`./stays/lis-002/?checkin=${checkIn}&checkout=${checkOut}`);
    await expect(page.getByText(/rooms? available\./)).toBeVisible();
    await page.getByRole('heading', { name: 'Guest reviews' }).scrollIntoViewIfNeeded();
    await expect(page.getByText(/newest first/)).toBeVisible();
    await page.evaluate(() => window.scrollTo(0, 0));
    await shot(page, '03-stay-details', width);

    await page
      .getByRole('link', { name: /^Reserve / })
      .first()
      .click();
    await expect(page.getByRole('button', { name: /Confirm reservation, €/ })).toBeVisible();
    await shot(page, '04-booking-review', width);
    await page.getByRole('button', { name: /Confirm reservation, €/ }).click();
    await expect(page.getByRole('heading', { name: 'Reserved' })).toBeVisible();
    await shot(page, '05-confirmed', width);

    await page.goto('./trips/');
    await expect(page.getByRole('region', { name: /Upcoming/ })).toBeVisible();
    await shot(page, '06-trips', width);

    await page
      .getByRole('button', { name: /^Cancel reservation at / })
      .first()
      .click();
    await expect(page.getByRole('dialog')).toBeVisible();
    await page.screenshot({ path: `${dir}/07-cancel-dialog-${width}.png` });
    await page.keyboard.press('Escape');

    // Error states: the catalog download fails; then a stale booking page loses the last unit.
    await page.route('**/_next/static/chunks/*.js', async (route) => {
      const response = await route.fetch();
      const body = await response.text();
      if (body.includes('Ochre Flats')) await route.abort('internetdisconnected');
      else await route.fulfill({ response, body });
    });
    await page.goto(`./?q=Rome&checkin=${checkIn}&checkout=${checkOut}`);
    await expect(
      page.getByRole('alert').filter({ hasText: 'Stays could not be loaded' }),
    ).toBeVisible();
    await shot(page, '08-error-search', width);
    await page.unrouteAll({ behavior: 'ignoreErrors' });

    const stay = singleUnitStay();
    const url = `./stays/${stay.accommodationId}/book/?room=${stay.roomTypeId}&checkin=${stay.checkIn}&checkout=${stay.checkOut}`;
    const other = await page.context().newPage();
    await page.goto(url);
    await other.goto(url);
    await expect(page.getByRole('button', { name: /Confirm reservation, €/ })).toBeVisible();
    await other.getByRole('button', { name: /Confirm reservation, €/ }).click();
    await expect(other.getByRole('heading', { name: 'Reserved' })).toBeVisible();
    await other.close();
    await page.getByRole('button', { name: /Confirm reservation, €/ }).click();
    await expect(
      page.getByRole('alert').filter({ hasText: 'could not be reserved' }),
    ).toBeVisible();
    await page.evaluate(() => window.scrollTo(0, 0));
    await shot(page, '09-error-booking', width);
  });
}
