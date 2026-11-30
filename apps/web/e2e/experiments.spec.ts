import { exposureEventId, formatCount, SEARCH_CARD_EXPERIMENT } from '@stopover/experimentation';
import type { Page } from '@playwright/test';
import { DEFAULT_SETTINGS, runSimulation } from '../src/features/experiments/simulation/settings';
import { CONTROL_PARTICIPANT, expect, test, TREATMENT_PARTICIPANT } from './fixtures';
import { stayDates } from './helpers';

interface StoredEvent {
  eventId: string;
  type: string;
  participantId: string;
  occurredAt: string;
  properties: { experimentKey?: string; variantKey?: string };
}

/** Every event the demo stored in this browser's IndexedDB (read after the app opened it). */
function storedEvents(page: Page): Promise<StoredEvent[]> {
  return page.evaluate(
    () =>
      new Promise<StoredEvent[]>((resolve, reject) => {
        const request = indexedDB.open('stopover-demo');
        request.onerror = () => reject(new Error(String(request.error)));
        request.onsuccess = () => {
          const db = request.result;
          if (!db.objectStoreNames.contains('events')) {
            db.close();
            resolve([]);
            return;
          }
          const all = db.transaction('events').objectStore('events').getAll();
          all.onsuccess = () => {
            db.close();
            resolve(all.result as StoredEvent[]);
          };
          all.onerror = () => reject(new Error(String(all.error)));
        };
      }),
  );
}

async function exposuresOf(page: Page, participantId: string) {
  return (await storedEvents(page)).filter(
    (e) => e.type === 'experiment_exposure' && e.participantId === participantId,
  );
}

function firstCard(page: Page) {
  return page.getByRole('list', { name: 'Search results' }).getByRole('article').first();
}

/** Gives the page time to make (or not make) a tracking call after the cards render. */
async function settle(page: Page) {
  await page.waitForLoadState('networkidle');
  await page.waitForTimeout(400);
}

function primaryRow(page: Page, variantName: string) {
  return page
    .getByRole('table', { name: /^Reservation conversion per variant/ })
    .getByRole('row')
    .filter({ hasText: variantName });
}

test.describe('experiments dashboard', () => {
  test('loads the simulated run that Node computes for the default seed', async ({ page }) => {
    const expected = runSimulation(SEARCH_CARD_EXPERIMENT, DEFAULT_SETTINGS).analysis;
    await page.goto('./engineering/experiments/');
    await expect(page.getByRole('heading', { level: 1, name: 'Search card design' })).toBeVisible();
    await expect(page.getByRole('tab', { name: 'Simulated participants' })).toHaveAttribute(
      'aria-selected',
      'true',
    );
    const [a, b] = expected.variants;
    await expect(primaryRow(page, 'Standard')).toContainText(formatCount(a!.participants));
    await expect(primaryRow(page, 'Total-first')).toContainText(formatCount(b!.participants));
    await expect(
      page.getByRole('heading', {
        name: expected.readiness.decisionReady ? 'Decision-ready' : 'Not decision-ready',
      }),
    ).toBeVisible();
    await expect(page.getByText('Across 400 simulated A/A runs')).toBeVisible();
  });

  test('a new seed recomputes the run, and the old seed brings the same numbers back', async ({
    page,
  }) => {
    const at = (seed: number) =>
      runSimulation(SEARCH_CARD_EXPERIMENT, { ...DEFAULT_SETTINGS, seed }).analysis.variants;
    await page.goto('./engineering/experiments/');
    const seed = page.getByLabel('Seed');
    const before = formatCount(at(2026)[0]!.participants);
    await expect(primaryRow(page, 'Standard')).toContainText(before);

    await seed.fill('7');
    await expect(primaryRow(page, 'Standard')).toContainText(formatCount(at(7)[0]!.participants));
    await expect(primaryRow(page, 'Total-first')).toContainText(
      formatCount(at(7)[1]!.participants),
    );
    await expect(page.getByRole('status').filter({ hasText: 'Simulated run' })).toContainText(
      'seed 7,',
    );

    await seed.fill('2026');
    await expect(primaryRow(page, 'Standard')).toContainText(before);
  });

  test('losing B exposures trips the sample ratio check and blocks the decision', async ({
    page,
  }) => {
    await page.goto('./engineering/experiments/');
    await expect(page.getByText('Split as configured')).toBeVisible();
    await page.getByLabel('B exposures lost').fill('8');
    const verdict = page.getByRole('region', { name: 'Not decision-ready' });
    await expect(verdict).toContainText('Sample ratio mismatch: participants split');
    await expect(page.getByText('Mismatch', { exact: true })).toBeVisible();
    await expect(page.getByRole('status').filter({ hasText: 'Simulated run' })).toContainText(
      'Injected: 8% of B exposures lost.',
    );
  });
});

test.describe('search cards in B', () => {
  test.use({ participant: TREATMENT_PARTICIPANT });

  test('long-stay totals fit in the treatment price column', async ({ page }) => {
    await page.setViewportSize({ width: 1024, height: 900 });
    const { checkIn, checkOut } = stayDates(30, 30);
    await page.goto(`./?q=Paris&checkin=${checkIn}&checkout=${checkOut}`);
    const card = firstCard(page);
    await expect(card).toHaveAttribute('data-variant', 'total-first');
    await expect(card).toContainText('Total for 30 nights');
    const total = card.getByText(/^€\d{1,3},\d{3}\.\d{2}$/).first();
    await expect(total).toBeVisible();
    await page.evaluate(() => document.fonts.ready);
    expect(
      await total.evaluate((element) => {
        const text = document.createRange();
        text.selectNodeContents(element);
        return (
          text.getClientRects().length === 1 &&
          text.getBoundingClientRect().right <= element.getBoundingClientRect().right + 1
        );
      }),
    ).toBe(true);
  });

  test('log exactly one exposure, and keep the variant across reloads', async ({ page }) => {
    const expectedId = exposureEventId(
      TREATMENT_PARTICIPANT,
      SEARCH_CARD_EXPERIMENT.key,
      'total-first',
      SEARCH_CARD_EXPERIMENT.startedAt,
    );
    await page.goto('./');
    await expect(firstCard(page)).toHaveAttribute('data-variant', 'total-first');
    await expect.poll(async () => (await exposuresOf(page, TREATMENT_PARTICIPANT)).length).toBe(1);

    for (let i = 0; i < 2; i++) {
      await page.reload();
      await expect(firstCard(page)).toHaveAttribute('data-variant', 'total-first');
      await settle(page);
    }
    // A new search re-renders the cards too.
    await page.getByRole('radio', { name: '9+ Exceptional' }).check();
    await expect(page).toHaveURL(/rating=9/);
    await settle(page);

    const exposures = await exposuresOf(page, TREATMENT_PARTICIPANT);
    expect(exposures).toHaveLength(1);
    expect(exposures[0]).toMatchObject({
      eventId: expectedId,
      properties: { experimentKey: 'search-card-design', variantKey: 'total-first' },
    });
  });

  test('a stopped experiment serves the standard cards and logs nothing; a new run starts over', async ({
    page,
  }) => {
    await page.goto('./engineering/experiments/');
    await page.getByRole('button', { name: 'Stop experiment' }).click();
    const dialog = page.getByRole('dialog', { name: 'Stop the experiment in this browser?' });
    await dialog.getByRole('button', { name: 'Stop experiment' }).click();
    await expect(page.getByRole('complementary', { name: 'Experiment status' })).toContainText(
      'Stopped',
    );

    await page.goto('./');
    await expect(firstCard(page)).toHaveAttribute('data-variant', 'standard');
    await settle(page);
    await expect(firstCard(page)).toHaveAttribute('data-variant', 'standard');
    expect(await exposuresOf(page, TREATMENT_PARTICIPANT)).toEqual([]);

    await page.goto('./engineering/experiments/#your-data');
    await expect(
      page.getByText('Not enrolled: the experiment is not running in this browser'),
    ).toBeVisible();

    await page.getByRole('button', { name: 'Start a new run' }).click();
    await expect(page.getByRole('button', { name: 'Stop experiment' })).toBeVisible();
    await page.goto('./');
    await expect(firstCard(page)).toHaveAttribute('data-variant', 'total-first');
    await expect.poll(async () => (await exposuresOf(page, TREATMENT_PARTICIPANT)).length).toBe(1);
  });

  test('the demo tab analyses this browser’s own events, kept apart from simulated ones', async ({
    page,
  }) => {
    await page.goto('./');
    await expect(firstCard(page)).toHaveAttribute('data-variant', 'total-first');
    await expect.poll(async () => (await exposuresOf(page, TREATMENT_PARTICIPANT)).length).toBe(1);

    await page.goto('./engineering/experiments/#your-data');
    await expect(page.getByRole('tab', { name: 'Your demo interactions' })).toHaveAttribute(
      'aria-selected',
      'true',
    );
    await expect(page.getByText(TREATMENT_PARTICIPANT)).toBeVisible();
    // The first data cell is the participant count (innerText skips the phone-only line).
    const participants = (name: string) => primaryRow(page, name).getByRole('cell').first();
    await expect(participants('Total-first')).toHaveText('1', { useInnerText: true });
    await expect(participants('Standard')).toHaveText('0', { useInnerText: true });
    const accounting = page.getByRole('region', { name: 'Where every event went' });
    await expect(accounting).toContainText('Your demo data');
    await expect(
      accounting
        .getByRole('row', { name: /^Other source/ })
        .getByRole('cell')
        .first(),
    ).toHaveText('0');
  });
});

test.describe('search cards in A', () => {
  test('log one exposure for the standard design', async ({ page }) => {
    await page.goto('./');
    await expect(firstCard(page)).toHaveAttribute('data-variant', 'standard');
    await expect.poll(async () => (await exposuresOf(page, CONTROL_PARTICIPANT)).length).toBe(1);
    const [exposure] = await exposuresOf(page, CONTROL_PARTICIPANT);
    expect(exposure?.properties.variantKey).toBe('standard');
  });
});

test('the engineering index links the experiments and reliability dashboards', async ({ page }) => {
  await page.goto('./');
  await page
    .getByRole('navigation', { name: 'Main' })
    .getByRole('link', { name: 'Engineering' })
    .click();
  await expect(page.getByRole('heading', { level: 1, name: 'Engineering' })).toBeVisible();
  await page.getByRole('link', { name: 'Reliability' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Reliability' })).toBeVisible();
  await page.goBack();
  await page.getByRole('link', { name: 'Experiments' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Search card design' })).toBeVisible();
});
