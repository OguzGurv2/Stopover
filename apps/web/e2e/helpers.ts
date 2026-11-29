import { addDays, deriveNightlyInventory, todayInTimeZone } from '@stopover/domain';
import { catalog, INVENTORY_SEED } from '@stopover/fixtures';
import { expect, type Locator, type Page } from '@playwright/test';
import {
  applyPreset,
  DEFAULT_FAULT_CONFIG,
  DEFAULT_FAULT_SETTINGS,
  serialiseFaultConfig,
} from '../src/platform/faults/config';
import { FAULTS_STORAGE_KEY } from '../src/platform/faults/state';

type FaultPatch = Parameters<typeof applyPreset>[1];

export const TIME_ZONE = 'Europe/Amsterdam';

/** Today where the browser thinks it is (the config pins the time zone). */
export function today(): string {
  return todayInTimeZone(new Date(), TIME_ZONE);
}

export function stayDates(offsetDays = 30, nights = 3) {
  const checkIn = addDays(today(), offsetDays);
  return { checkIn, checkOut: addDays(checkIn, nights) };
}

/**
 * A stay, room and one-night date where exactly one unit is free (derived inventory), so a
 * second booking must fail. Found from the same pure functions the app uses.
 */
export function singleUnitStay() {
  for (const room of catalog.roomTypes) {
    if (room.maxGuests < 2) continue;
    for (let offset = 14; offset < 150; offset++) {
      const checkIn = addDays(today(), offset);
      if (deriveNightlyInventory(INVENTORY_SEED, room, checkIn) === 1) {
        return {
          accommodationId: room.accommodationId,
          roomTypeId: room.id,
          checkIn,
          checkOut: addDays(checkIn, 1),
        };
      }
    }
  }
  throw new Error('no single-unit night in the catalog');
}

/** Presses Tab until `target` has focus, proving it is reachable by keyboard. */
export async function tabTo(page: Page, target: Locator, maxPresses = 80): Promise<void> {
  for (let i = 0; i < maxPresses; i++) {
    if (await target.evaluate((el) => el === document.activeElement)) return;
    await page.keyboard.press('Tab');
  }
  await expect(target).toBeFocused();
}

/**
 * Switches failure scenarios on for every page of the context, the way the dashboard stores
 * them (localStorage), before any page script runs. Use the dashboard's own controls where the
 * test is about them.
 */
export async function setFaults(page: Page, patch: FaultPatch, seed = 1): Promise<void> {
  const value = serialiseFaultConfig({
    ...DEFAULT_FAULT_CONFIG,
    seed,
    settings: applyPreset(DEFAULT_FAULT_SETTINGS, patch),
  });
  await page.evaluate(
    ([key, raw]) => {
      window.localStorage.setItem(key, raw);
      // Tell this tab too; other tabs hear the storage event.
      window.dispatchEvent(new StorageEvent('storage', { key }));
    },
    [FAULTS_STORAGE_KEY, value] as const,
  );
}

export async function clearFaults(page: Page): Promise<void> {
  await page.evaluate((key) => {
    window.localStorage.removeItem(key);
    window.dispatchEvent(new StorageEvent('storage', { key }));
  }, FAULTS_STORAGE_KEY);
}
