import { expect, test, useStandInPhotos } from './fixtures';
import { stayDates } from './helpers';

test.describe('without JavaScript', () => {
  test.use({ javaScriptEnabled: false, viewport: { width: 360, height: 800 } });

  test('the search page still lists stays and explains what needs JavaScript', async ({ page }) => {
    await page.goto('./');
    await expect(page.getByRole('heading', { name: 'Find a short stay' })).toBeVisible();
    await expect(
      page.getByRole('list', { name: 'Search results' }).getByRole('article'),
    ).toHaveCount(12);
    await expect(page.locator('noscript p').first()).toBeVisible();
    expect(await page.content()).toContain('Filters, sorting and live search need JavaScript');
    await expect(page.getByRole('navigation', { name: 'Browse by city' })).toHaveCount(0);
    await expect(page.getByRole('search')).toHaveAttribute('method', 'get');
    await page.getByRole('list', { name: 'Search results' }).getByRole('link').first().click();
    await expect(page.getByRole('heading', { name: 'Rooms and prices' })).toBeVisible();
    expect(await page.content()).toContain('Checking prices and reserving need JavaScript');
    await expect(
      page.getByRole('heading', { name: /Room|Apartment|Dorm|Suite/ }).first(),
    ).toBeVisible();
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
  // The bundler's chunk loader retries a failed download on its own before giving up, which
  // can take several seconds under load.
  await expect(alert).toContainText('Check your connection and try again.', { timeout: 20_000 });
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
  await expect(
    page.getByRole('list', { name: 'Search results' }).getByRole('article').first(),
  ).toContainText('total');
  expect(chunks).toEqual([]);
  await page.goto('./stays/ber-003/');
  await page.getByRole('heading', { name: 'Guest reviews' }).scrollIntoViewIfNeeded();
  await expect(page.getByText(/newest first/)).toBeVisible();
  expect(chunks).toHaveLength(1);
});

test('room photos fall back to the building drawing when the image CDN is unreachable', async ({
  page,
}) => {
  await page.goto('./?q=Vienna');
  const firstFrame = page
    .getByRole('list', { name: 'Search results' })
    .locator('[data-photo-state]')
    .first();
  await expect(firstFrame).toHaveAttribute('data-photo-state', 'failed');
  await expect(firstFrame.locator('svg')).toBeVisible();
  await expect(firstFrame.locator('img')).toHaveCount(0);
});

test('room photos are requested at the frame size, cropped, and prioritised above the fold', async ({
  page,
}) => {
  const requested = await useStandInPhotos(page);
  await page.goto('./?q=Vienna');
  const frames = page.getByRole('list', { name: 'Search results' }).locator('[data-photo-state]');
  await expect(frames.first()).toHaveAttribute('data-photo-state', 'loaded');
  await expect(frames.first().locator('img')).toHaveAttribute('fetchpriority', 'high');
  await expect(frames.nth(5).locator('img')).toHaveAttribute('loading', 'lazy');
  const first = new URL(requested[0]!);
  expect(first.searchParams.get('auto')).toBe('format');
  expect(first.searchParams.get('fit')).toBe('crop');
  expect(Number(first.searchParams.get('w'))).toBe(Number(first.searchParams.get('h')));

  await page.goto('./stays/vie-004/');
  const gallery = page.getByRole('region', { name: 'Photos and drawing' });
  await expect(gallery.locator('[data-photo-state="loaded"]').first()).toBeVisible();
  await expect(
    gallery.getByRole('link', { name: /^Photo: .+ \/ Unsplash$/ }).first(),
  ).toHaveAttribute('href', /^https:\/\/unsplash\.com\/photos\//);
  await expect(
    gallery.getByText(/stock images: they show the kind of room, not this property/),
  ).toBeVisible();
});
