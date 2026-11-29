import type { IsoDate, RoomType } from '@stopover/contracts';
import {
  addDays,
  BOOKING_HORIZON_DAYS,
  deriveNightlyInventory,
  deriveNightlyRate,
  enumerateNights,
  type ReservedStay,
} from '@stopover/domain';
import { INVENTORY_SEED } from '@stopover/fixtures';
import type { NightInventory, Prisma } from './generated/client.js';
import { isoDate, sqlDate } from './settings.js';

export interface InventoryQuery {
  checkIn: IsoDate;
  checkOut: IsoDate;
  roomTypeIds: readonly string[];
  destinationId?: string;
}

export interface InventorySnapshot {
  nights: { roomTypeId: string; date: IsoDate; unitsAvailable: number; rateCents: number }[];
  /** Per-night reservation overlay for the shared domain, reconstructed from stored units. */
  reservations: ReservedStay[];
  searchVersion: string;
}

export async function topUpInventory(
  db: Pick<Prisma.TransactionClient, 'nightInventory'>,
  roomTypes: readonly RoomType[],
  today: IsoDate,
): Promise<void> {
  const end = addDays(today, BOOKING_HORIZON_DAYS);
  const counts = await db.nightInventory.groupBy({
    by: ['date'],
    where: {
      date: { gte: sqlDate(today), lt: sqlDate(end) },
      roomTypeId: { in: roomTypes.map(({ id }) => id) },
    },
    _count: { _all: true },
  });
  const complete = new Set(
    counts.filter((row) => row._count._all === roomTypes.length).map((row) => isoDate(row.date)),
  );
  const missing = enumerateNights(today, end).filter((date) => !complete.has(date));
  if (missing.length === 0) return;

  const dates = missing.map((date) => ({ date, sql: sqlDate(date) }));
  const sortedRooms = [...roomTypes].sort((a, b) => a.id.localeCompare(b.id));
  const rows = sortedRooms.flatMap((roomType) =>
    dates.map(({ date, sql }) => {
      const initialUnits = deriveNightlyInventory(INVENTORY_SEED, roomType, date);
      return {
        roomTypeId: roomType.id,
        date: sql,
        initialUnits,
        unitsAvailable: initialUnits,
        rateCents: deriveNightlyRate(INVENTORY_SEED, roomType, date),
      };
    }),
  );

  // Keep existing rows, including any units already consumed by reservations.
  for (let offset = 0; offset < rows.length; offset += 5_000) {
    await db.nightInventory.createMany({
      data: rows.slice(offset, offset + 5_000),
      skipDuplicates: true,
    });
  }
}

export function readNights(
  db: Pick<Prisma.TransactionClient, 'nightInventory'>,
  query: InventoryQuery,
): Promise<NightInventory[]> {
  return db.nightInventory.findMany({
    where: {
      roomTypeId: { in: [...query.roomTypeIds] },
      date: { gte: sqlDate(query.checkIn), lt: sqlDate(query.checkOut) },
    },
    orderBy: [{ roomTypeId: 'asc' }, { date: 'asc' }],
  });
}

export function reservationOverlay(rows: readonly NightInventory[]): ReservedStay[] {
  const overlay: ReservedStay[] = [];
  for (const row of rows) {
    const checkIn = isoDate(row.date);
    const stay = {
      roomTypeId: row.roomTypeId,
      checkIn,
      checkOut: addDays(checkIn, 1),
      status: 'confirmed' as const,
    };
    for (let unit = row.unitsAvailable; unit < row.initialUnits; unit++) overlay.push(stay);
  }
  return overlay;
}
