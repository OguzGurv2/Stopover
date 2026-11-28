import type { IsoDate, NightlyRate, RoomType } from '@stopover/contracts';
import { dayOfWeek, enumerateNights, monthOf } from './dates.js';
import { hashToUnit } from './random.js';

/**
 * Nightly availability and rates are *derived*, not stored: a pure function of
 * (seed, room type, date). Both modes call these, so the browser demo needs no inventory table
 * and the API seed script materialises the same numbers into PostgreSQL.
 */

type RoomTypeInput = Pick<RoomType, 'id' | 'baseRateCents' | 'baseInventory'>;

/** Price multiplier by month (index 0 = January). Northern-hemisphere city-break seasonality. */
const SEASON_FACTOR = [0.85, 0.85, 0.95, 1.0, 1.05, 1.15, 1.25, 1.25, 1.1, 1.0, 0.9, 1.1] as const;
/** Price multiplier by night of week (index 0 = Sunday night). Friday and Saturday cost more. */
const WEEKDAY_FACTOR = [0.95, 0.92, 0.92, 0.95, 1.0, 1.15, 1.18] as const;

function seasonPressure(date: IsoDate): number {
  // 0 in the quietest month, 1 in the busiest.
  const factor = SEASON_FACTOR[monthOf(date) - 1] ?? 1;
  return (factor - 0.85) / 0.4;
}

function isWeekendNight(date: IsoDate): boolean {
  const dow = dayOfWeek(date);
  return dow === 5 || dow === 6;
}

/**
 * Units of `roomType` still free on the night of `date` before any reservation made in this
 * app: the rest are treated as taken by (synthetic) other guests. Busier in summer and at
 * weekends, with per-night noise; occasionally 0 (sold out), never above `baseInventory`.
 */
export function deriveNightlyInventory(
  seed: number,
  roomType: RoomTypeInput,
  date: IsoDate,
): number {
  const noise = hashToUnit(`${seed}:inventory:${roomType.id}:${date}`) - 0.5;
  const occupancy =
    0.15 + 0.3 * seasonPressure(date) + (isWeekendNight(date) ? 0.12 : 0) + noise * 0.4;
  const taken = Math.round(roomType.baseInventory * Math.min(1, Math.max(0, occupancy)));
  return roomType.baseInventory - taken;
}

/**
 * Nightly rate in cents for the night of `date`: base rate × season × weekday × ±6 % noise,
 * rounded to whole euros. Deterministic, so a quoted price never changes on reload.
 */
export function deriveNightlyRate(seed: number, roomType: RoomTypeInput, date: IsoDate): number {
  const season = SEASON_FACTOR[monthOf(date) - 1] ?? 1;
  const weekday = WEEKDAY_FACTOR[dayOfWeek(date)] ?? 1;
  const noise = 0.94 + 0.12 * hashToUnit(`${seed}:rate:${roomType.id}:${date}`);
  const cents = roomType.baseRateCents * season * weekday * noise;
  return Math.max(100, Math.round(cents / 100) * 100);
}

export function deriveNightlyRates(
  seed: number,
  roomType: RoomTypeInput,
  checkIn: IsoDate,
  checkOut: IsoDate,
): NightlyRate[] {
  return enumerateNights(checkIn, checkOut).map((date) => ({
    date,
    rateCents: deriveNightlyRate(seed, roomType, date),
  }));
}
