import type { Page } from '@playwright/test';
import {
  API_ROUTES,
  buildApiPath,
  HTTP_HEADER,
  reliabilitySnapshotSchema,
  reservationSchema,
  searchResultPageSchema,
} from '@stopover/contracts';
import { bookingReference, money } from '../../src/lib/format';
import { readAppConfig } from '../../src/platform/config';
import { expect, test } from '../fixtures';
import { stayDates } from '../helpers';

const apiUrl = readAppConfig().apiUrl;

// A fresh anonymous participant keeps Trips isolated across runs against the same database.
test.use({ participant: null });

async function apiResponse(
  page: Page,
  route: { method: string; path: string },
  query: Record<string, string> = {},
) {
  const target = new URL(`${apiUrl}${route.path}`);
  const response = await page.waitForResponse((response) => {
    const url = new URL(response.url());
    return (
      url.origin === target.origin &&
      url.pathname === target.pathname &&
      response.request().method() === route.method &&
      Object.entries(query).every(([key, value]) => url.searchParams.get(key) === value)
    );
  });
  expect(response.ok(), `${response.status()} ${response.url()}`).toBe(true);
  expect(await response.headerValue(HTTP_HEADER.requestId)).toMatch(/\S/);
  return response;
}

test('a dated search, reservation, Trips and cancellation use the local API', async ({ page }) => {
  const { checkIn, checkOut } = stayDates(35, 3);
  const search = { q: 'Vienna', checkin: checkIn, checkout: checkOut };
  const [searchResponse] = await Promise.all([
    apiResponse(page, API_ROUTES.searchStays, search),
    page.goto(`./?${new URLSearchParams(search)}`),
  ]);
  const firstStay = searchResultPageSchema.parse(await searchResponse.json()).items[0];
  if (!firstStay?.offer) throw new Error('Expected a priced stay in the local API search results');

  const name = firstStay.accommodation.name;
  const firstResult = page
    .getByRole('list', { name: 'Search results' })
    .getByRole('article')
    .first();
  await expect(firstResult.getByRole('heading')).toHaveText(name);
  await expect(firstResult).toContainText(money(firstStay.offer.price.totalCents));
  await firstResult.getByRole('link').click();
  await page
    .getByRole('link', { name: /^Reserve / })
    .first()
    .click();

  const [created] = await Promise.all([
    apiResponse(page, API_ROUTES.createReservation),
    page.getByRole('button', { name: /Confirm reservation, €/ }).click(),
  ]);
  expect(created.status()).toBe(201);
  const reservation = reservationSchema.parse(await created.json());
  expect(reservation).toMatchObject({
    accommodationId: firstStay.accommodation.id,
    checkIn,
    checkOut,
    status: 'confirmed',
  });
  await expect(page.getByRole('heading', { name: 'Reserved' })).toBeVisible();

  const [listed] = await Promise.all([
    apiResponse(page, API_ROUTES.listReservations, { participantId: reservation.participantId }),
    page.getByRole('link', { name: 'View your trips' }).click(),
  ]);
  expect(reservationSchema.array().parse(await listed.json())).toContainEqual(
    expect.objectContaining({ id: reservation.id, status: 'confirmed' }),
  );
  const upcoming = page.getByRole('region', { name: /Upcoming/ }).getByRole('article', { name });
  await expect(upcoming.getByText(bookingReference(reservation.id), { exact: true })).toBeVisible();
  await upcoming.getByRole('button', { name: `Cancel reservation at ${name}` }).click();

  const cancelRoute = API_ROUTES.cancelReservation;
  const [cancelled] = await Promise.all([
    apiResponse(page, {
      ...cancelRoute,
      path: buildApiPath(cancelRoute.path, { reservationId: reservation.id }),
    }),
    page.getByRole('dialog').getByRole('button', { name: 'Cancel reservation' }).click(),
  ]);
  expect(reservationSchema.parse(await cancelled.json())).toMatchObject({
    id: reservation.id,
    status: 'cancelled',
  });
  await expect(page.getByText(`Your stay at ${name} is cancelled.`)).toBeVisible();
  await expect(
    page.getByRole('region', { name: /Cancelled/ }).getByRole('article', { name }),
  ).toBeVisible();
});

test('Reliability shows the API search measurements in the Local API tab', async ({ page }) => {
  await Promise.all([
    apiResponse(page, API_ROUTES.searchStays, { q: 'Lisbon' }),
    page.goto('./?q=Lisbon'),
  ]);
  await expect(page.getByRole('heading', { name: /stays in Lisbon/ })).toBeVisible();
  await page.goto('./engineering/reliability/#simulated');
  const simulated = page.getByRole('tabpanel', { name: 'Simulated 28 days' });
  await expect(simulated.getByRole('heading', { name: 'Error budget burn-down' })).toBeVisible();

  const localTab = page.getByRole('tab', { name: 'Local API' });
  const [metricsResponse] = await Promise.all([
    apiResponse(page, API_ROUTES.reliabilitySnapshot, { source: 'measured-local-api' }),
    localTab.click(),
  ]);
  const snapshot = reliabilitySnapshotSchema.parse(await metricsResponse.json());
  expect(snapshot.source).toBe('measured-local-api');
  const searchRequests = snapshot.services.find(({ service }) => service === 'search')?.totals
    .requests;
  expect(searchRequests).toBeGreaterThan(0);

  await expect(localTab).toHaveAttribute('aria-selected', 'true');
  await expect(simulated).toBeHidden();
  const localPanel = page.getByRole('tabpanel', { name: 'Local API' });
  await expect(localPanel.getByText('API measurements loaded.')).toBeVisible();
  const services = localPanel.getByRole('region', { name: 'Services' });
  await expect(services.getByText('measured-local-api', { exact: true })).toBeVisible();
  const searchRow = services.getByRole('row', { name: /^Search/ });
  await expect(searchRow.getByRole('cell').first()).toHaveText(
    searchRequests!.toLocaleString('en-GB'),
  );
});
