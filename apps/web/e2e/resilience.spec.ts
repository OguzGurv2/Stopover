import { expect, test } from '@playwright/test';
import { stayDates } from './helpers';

test.describe('without JavaScript', () => {
  test.use({ javaScriptEnabled: false });

  test('the search page still lists stays and explains what needs JavaScript', async ({ page }) => {
    await page.goto('./');
    await expect(page.getByRole('heading', { name: 'Find a short stay' })).toBeVisible();
    await expect(page.getByRole('list', { name: 'Search results' }).getByRole('article')).toHaveCount(12);
    // Playwright's text engine skips <noscript>; check the markup the browser is showing.
    expect(await page.content()).toContain('Filters, sorting and live search need JavaScript');
    await expect(page.getByRole('search')).toHaveAttribute('method', 'get');
    await page.getByRole('list', { name: 'Search results' }).getByRole('link').first().click();
    await expect(page.getByRole('heading', { name: 'Rooms and prices' })).toBeVisible();
    expect(await page.content()).toContain('Checking prices and reserving need JavaScript');
    await expect(page.getByRole('heading', { name: /Room|Apartment|Dorm|Suite/ }).first()).toBeVisible();
  });
});

test('a failed catalog download shows an error and recovers on retry', async ({ page }) => {
  // The catalog chunk is the one carrying the stay data. The runtime retries a failed chunk
  // load once by itself, so keep failing until the guest presses "Try again".
  let offline = true;
  let blocked = 0;
  await page.route('**/_next/static/chunks/*.js', async (route) => {
    const response = await route.fetch();
    const body = await response.text();
    if (offline && body.includes('Ochre Flats')) {
      blocked++;
      await route.abort('internetdisconnected');
      return;
    }
    await route.fulfill({ response, body });
  });
  await page.goto('./?q=Berlin');
  const alert = page.getByRole('alert').filter({ hasText: 'Stays could not be loaded' });
  await expect(alert).toContainText('Check your connection and try again.');
  expect(blocked).toBeGreaterThan(0);
  offline = false;
  await alert.getByRole('button', { name: 'Try again' }).click();
  await expect(page.getByRole('heading', { name: /stays in Berlin/ })).toBeVisible();
  await expect(alert).toHaveCount(0);
});

test('reviews come from a separate chunk that only the stay page loads', async ({ page }) => {
  const chunks: string[] = [];
  page.on('response', async (response) => {
    if (response.url().includes('/_next/static/chunks/') && response.url().endsWith('.js')) {
      const body = await response.text();
      if (body.includes('Blackout curtains meant we slept well')) chunks.push(response.url());
    }
  });
  const { checkIn, checkOut } = stayDates(20, 2);
  await page.goto(`./?checkin=${checkIn}&checkout=${checkOut}`);
  await expect(page.getByRole('list', { name: 'Search results' }).getByRole('article').first()).toContainText('total');
  expect(chunks).toEqual([]);
  await page.goto('./stays/ber-003/');
  await page.getByRole('heading', { name: 'Guest reviews' }).scrollIntoViewIfNeeded();
  await expect(page.getByText(/newest first/)).toBeVisible();
  expect(chunks).toHaveLength(1);
});
