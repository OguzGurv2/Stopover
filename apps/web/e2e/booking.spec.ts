import { expect, test } from './fixtures';
import { singleUnitStay, stayDates, tabTo } from './helpers';

test('city shortcuts keep dates and guests and update the current city', async ({ page }) => {
  const { checkIn, checkOut } = stayDates(30, 3);
  await page.goto(`./?q=Lisbon&checkin=${checkIn}&checkout=${checkOut}&guests=3`);
  const cities = page.getByRole('navigation', { name: 'Browse by city' });
  await expect(cities.getByRole('link', { name: 'Lisbon' })).toHaveAttribute(
    'aria-current',
    'true',
  );

  const paris = cities.getByRole('link', { name: 'Paris', exact: true });
  await paris.click();
  await expect(page).toHaveURL(
    new RegExp(`q=Paris&checkin=${checkIn}&checkout=${checkOut}&guests=3`),
  );
  await expect(page.getByRole('heading', { name: /stays in Paris/ })).toBeVisible();
  await expect(paris).toHaveAttribute('aria-current', 'true');
  await expect(page.getByRole('combobox', { name: 'Destination' })).toHaveValue('Paris');
});

test('search, open a stay, reserve, see it in Trips and cancel it', async ({ page }) => {
  const { checkIn, checkOut } = stayDates(35, 3);
  await page.goto('./');
  await expect(page.getByRole('heading', { name: 'Find a short stay' })).toBeVisible();

  const destination = page.getByRole('combobox', { name: 'Destination' });
  await destination.fill('Vie');
  await page.getByRole('option', { name: /Vienna/ }).click();
  await page.getByLabel('Check-in').fill(checkIn);
  await page.getByLabel('Check-out').fill(checkOut);
  await expect(page).toHaveURL(new RegExp(`q=Vienna&checkin=${checkIn}&checkout=${checkOut}`));
  await expect(page.getByRole('heading', { name: /stays in Vienna/ })).toBeVisible();

  const firstResult = page
    .getByRole('list', { name: 'Search results' })
    .getByRole('article')
    .first();
  await expect(firstResult).toContainText('total');
  const name = (await firstResult.getByRole('heading').textContent())!.trim();
  await firstResult.getByRole('link').click();

  await expect(page.getByRole('heading', { level: 1, name })).toBeVisible();
  await expect(page.getByText(/rooms? available\./)).toBeVisible();
  await page
    .getByRole('link', { name: /^Reserve / })
    .first()
    .click();

  await expect(page.getByRole('heading', { name: 'Review and reserve' })).toBeVisible();
  await expect(page.getByText('No name, email or card needed')).toBeVisible();
  const confirm = page.getByRole('button', { name: /Confirm reservation, €/ });
  const total = (await confirm.textContent())!.split(', ')[1]!;
  await confirm.click();

  await expect(page.getByRole('heading', { name: 'Reserved' })).toBeFocused();
  await page.getByRole('link', { name: 'View your trips' }).click();

  const upcoming = page.getByRole('region', { name: /Upcoming/ });
  await expect(upcoming.getByRole('article', { name })).toContainText(total);
  await upcoming.getByRole('button', { name: `Cancel reservation at ${name}` }).click();
  const dialog = page.getByRole('dialog', { name: `Cancel your stay at ${name}?` });
  await dialog.getByRole('button', { name: 'Cancel reservation' }).click();
  await expect(page.getByText(`Your stay at ${name} is cancelled.`)).toBeVisible();
  await expect(
    page.getByRole('region', { name: /Cancelled/ }).getByRole('article', { name }),
  ).toBeVisible();
});

test('back and forward replay searches from the URL', async ({ page }) => {
  await page.goto('./?q=Lisbon');
  await expect(page.getByRole('heading', { name: /stays in Lisbon/ })).toBeVisible();
  await page.getByRole('radio', { name: '9+ Exceptional' }).check();
  await expect(page).toHaveURL(/rating=9/);
  await page.goBack();
  await expect(page).not.toHaveURL(/rating=9/);
  await expect(page.getByRole('radio', { name: 'Any score' })).toBeChecked();
  await page.goForward();
  await expect(page.getByRole('radio', { name: '9+ Exceptional' })).toBeChecked();
});

test('"Show more" appends the next page and moves focus to it', async ({ page }) => {
  await page.goto('./');
  const results = page.getByRole('list', { name: 'Search results' }).getByRole('article');
  await expect(results).toHaveCount(12);
  await page.getByRole('button', { name: 'Show 12 more' }).click();
  await expect(results).toHaveCount(24);
  await expect(results.nth(12).getByRole('heading')).toBeFocused();
});

test('a second guest cannot take the last unit: the stale page says so', async ({ browser }) => {
  const context = await browser.newContext();
  await context.route('https://images.unsplash.com/**', (route) => route.abort('blockedbyclient'));
  const stay = singleUnitStay();
  const url = `./stays/${stay.accommodationId}/book/?room=${stay.roomTypeId}&checkin=${stay.checkIn}&checkout=${stay.checkOut}`;
  const first = await context.newPage();
  const second = await context.newPage();
  await first.goto(url);
  await second.goto(url);
  await expect(second.getByRole('button', { name: /Confirm reservation, €/ })).toBeEnabled();
  await first.getByRole('button', { name: /Confirm reservation, €/ }).click();
  await expect(first.getByRole('heading', { name: 'Reserved' })).toBeVisible();

  await second.getByRole('button', { name: /Confirm reservation, €/ }).click();
  const summary = second.getByRole('alert').filter({ hasText: 'could not be reserved' });
  await expect(summary).toContainText('no longer available');
  await expect(summary).toBeFocused();
  await context.close();
});

test('the booking flow works with the keyboard alone', async ({ page }) => {
  const { checkIn, checkOut } = stayDates(40, 2);
  await page.goto(`./stays/par-004/?checkin=${checkIn}&checkout=${checkOut}`);
  await expect(page.getByText(/rooms? available\./)).toBeVisible();

  const reserve = page.getByRole('link', { name: /^Reserve / }).first();
  await tabTo(page, reserve);
  await page.keyboard.press('Enter');

  const confirm = page.getByRole('button', { name: /Confirm reservation, €/ });
  await expect(confirm).toBeVisible();
  await tabTo(page, confirm);
  await page.keyboard.press('Enter');
  await expect(page.getByRole('heading', { name: 'Reserved' })).toBeFocused();

  await tabTo(page, page.getByRole('link', { name: 'View your trips' }));
  await page.keyboard.press('Enter');
  const cancel = page.getByRole('button', { name: /^Cancel reservation at / }).first();
  await tabTo(page, cancel);
  await page.keyboard.press('Enter');
  const dialog = page.getByRole('dialog');
  await expect(dialog).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(dialog).toBeHidden();
  await expect(cancel).toBeFocused();
  await page.keyboard.press('Enter');
  await tabTo(page, dialog.getByRole('button', { name: 'Cancel reservation' }), 6);
  await page.keyboard.press('Enter');
  await expect(page.getByText(/is cancelled\./)).toBeVisible();
});

test('the destination combobox works with the keyboard', async ({ page }) => {
  await page.goto('./');
  const destination = page.getByRole('combobox', { name: 'Destination' });
  await tabTo(page, destination);
  await page.keyboard.type('ro');
  await page.keyboard.press('ArrowDown');
  await expect(destination).toHaveAttribute('aria-activedescendant', /.+/);
  await page.keyboard.press('Enter');
  await expect(destination).toHaveValue('Rome');
  await expect(page).toHaveURL(/q=Rome/);
  await expect(page.getByRole('heading', { name: /stays in Rome/ })).toBeVisible();
});
