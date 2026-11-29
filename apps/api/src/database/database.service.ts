import { randomUUID } from 'node:crypto';
import { Injectable, type OnModuleDestroy, type OnModuleInit } from '@nestjs/common';
import {
  cancelReservationInputSchema,
  createReservationInputSchema,
  idempotencyKeySchema,
  listReservationsQuerySchema,
  reservationSchema,
  ServiceError,
  type CancelReservationInput,
  type Catalog,
  type CreateReservationInput,
  type CreateReservationOptions,
  type ListReservationsQuery,
  type Reservation,
} from '@stopover/contracts';
import {
  buildReservation,
  cancelReservation as applyCancellation,
  enumerateNights,
  indexCatalog,
  prepareReservation,
  reservationFingerprint,
  validateStayDates,
} from '@stopover/domain';
import { INVENTORY_SEED } from '@stopover/fixtures';
import { readCatalog } from './catalog.js';
import { createDatabaseClient } from './client.js';
import type { Prisma, Reservation as ReservationRow } from './generated/client.js';
import {
  readNights,
  reservationOverlay,
  topUpInventory,
  type InventoryQuery,
  type InventorySnapshot,
} from './inventory.js';
import { bookingDate, isoDate, sqlDate } from './settings.js';

export type { InventoryQuery, InventorySnapshot } from './inventory.js';
export { bookingDate } from './settings.js';

function reservationFromRow(row: ReservationRow): Reservation {
  return reservationSchema.parse({
    ...row,
    checkIn: isoDate(row.checkIn),
    checkOut: isoDate(row.checkOut),
    freeCancellationUntil: row.freeCancellationUntil && isoDate(row.freeCancellationUntil),
    createdAt: row.createdAt.toISOString(),
    cancelledAt: row.cancelledAt?.toISOString() ?? null,
  });
}

async function searchVersion(
  db: Pick<Prisma.TransactionClient, 'destination'>,
  destinationId?: string,
): Promise<string> {
  if (destinationId !== undefined) {
    const row = await db.destination.findUnique({
      where: { id: destinationId },
      select: { searchVersion: true },
    });
    return row?.searchVersion.toString() ?? '0';
  }

  const rows = await db.destination.findMany({
    orderBy: { id: 'asc' },
    select: { id: true, searchVersion: true },
  });
  return rows.map((row) => `${row.id}:${row.searchVersion}`).join(',');
}

@Injectable()
export class DatabaseService implements OnModuleInit, OnModuleDestroy {
  readonly client = createDatabaseClient();
  private catalog?: Promise<Catalog>;
  private horizon?: { today: string; ready: Promise<void> };

  async onModuleInit(): Promise<void> {
    await this.ensureInventory(bookingDate());
  }

  async onModuleDestroy(): Promise<void> {
    await this.client.$disconnect();
  }

  getCatalog(): Promise<Catalog> {
    this.catalog ??= readCatalog(this.client).catch((error: unknown) => {
      this.catalog = undefined;
      throw error;
    });
    return this.catalog;
  }

  getSearchVersion(destinationId?: string): Promise<string> {
    return searchVersion(this.client, destinationId);
  }

  async getInventorySnapshot(query: InventoryQuery): Promise<InventorySnapshot> {
    const today = bookingDate();
    const issues = validateStayDates(query, { today });
    if (issues.length > 0) {
      throw ServiceError.validation(issues.map(({ field, message }) => ({ path: field, message })));
    }
    await this.ensureInventory(today);
    return this.client.$transaction(
      async (tx) => {
        const rows = await readNights(tx, query);
        return {
          nights: rows.map(({ roomTypeId, date, unitsAvailable, rateCents }) => ({
            roomTypeId,
            date: isoDate(date),
            unitsAvailable,
            rateCents,
          })),
          reservations: reservationOverlay(rows),
          searchVersion: await searchVersion(tx, query.destinationId),
        };
      },
      { isolationLevel: 'RepeatableRead' },
    );
  }

  async createReservation(
    input: CreateReservationInput,
    options: CreateReservationOptions,
  ): Promise<Reservation> {
    options.signal?.throwIfAborted();
    const key = idempotencyKeySchema.safeParse(options.idempotencyKey);
    if (!key.success) throw ServiceError.fromZodError(key.error, 'Invalid idempotency key');
    const parsed = createReservationInputSchema.safeParse(input);
    if (!parsed.success) throw ServiceError.fromZodError(parsed.error);

    const request = parsed.data;
    const fingerprint = reservationFingerprint(request);
    const now = new Date();
    const today = bookingDate(now);
    await this.ensureInventory(today);

    return this.client.$transaction(async (tx) => {
      // Hold the key through commit, so concurrent retries can replay before touching inventory.
      await tx.$queryRaw`SELECT pg_advisory_xact_lock(hashtextextended(${key.data}, 0))::text`;
      const previous = await tx.idempotencyKey.findUnique({
        where: { key: key.data },
        include: { reservation: true },
      });
      if (previous) {
        if (previous.fingerprint !== fingerprint) {
          throw new ServiceError(
            'IDEMPOTENCY_KEY_REUSED',
            'This idempotency key was already used for a different reservation request',
            {
              details: { idempotencyKey: key.data },
            },
          );
        }
        return reservationFromRow({
          ...previous.reservation,
          status: 'confirmed',
          cancelledAt: null,
          refundCents: null,
        });
      }

      const rows = await readNights(tx, { ...request, roomTypeIds: [request.roomTypeId] });
      const prepared = prepareReservation(await this.getCatalog(), request, {
        seed: INVENTORY_SEED,
        today,
        reservations: reservationOverlay(rows),
      });
      const nights = enumerateNights(request.checkIn, request.checkOut);
      if (rows.length !== nights.length) {
        throw new ServiceError('INTERNAL', 'The booking horizon is missing inventory rows');
      }

      options.signal?.throwIfAborted();
      // Every writer takes inventory locks in ascending date order.
      for (const date of nights) {
        const changed = await tx.nightInventory.updateMany({
          where: { roomTypeId: request.roomTypeId, date: sqlDate(date), unitsAvailable: { gt: 0 } },
          data: { unitsAvailable: { decrement: 1 } },
        });
        if (changed.count !== 1) {
          throw new ServiceError(
            'NOT_AVAILABLE',
            'A room sold out before the reservation could be saved',
            {
              details: { soldOutNights: [date] },
            },
          );
        }
      }

      const reservation = buildReservation(prepared, {
        id: randomUUID(),
        createdAt: now.toISOString(),
      });
      await tx.reservation.create({
        data: {
          ...reservation,
          checkIn: sqlDate(reservation.checkIn),
          checkOut: sqlDate(reservation.checkOut),
          freeCancellationUntil:
            reservation.freeCancellationUntil && sqlDate(reservation.freeCancellationUntil),
          createdAt: now,
          cancelledAt: null,
        },
      });
      await tx.idempotencyKey.create({
        data: { key: key.data, fingerprint, reservationId: reservation.id },
      });
      await this.bumpSearchVersion(tx, prepared.accommodation.destinationId);
      return reservation;
    });
  }

  async cancelReservation(input: CancelReservationInput): Promise<Reservation> {
    const parsed = cancelReservationInputSchema.safeParse(input);
    if (!parsed.success) throw ServiceError.fromZodError(parsed.error);
    const { reservationId, participantId } = parsed.data;

    return this.client.$transaction(async (tx) => {
      const locked = await tx.$queryRaw<{ id: string }[]>`
        SELECT "id" FROM "Reservation"
        WHERE "id" = ${reservationId}::uuid AND "participantId" = ${participantId}
        FOR UPDATE
      `;
      if (locked.length === 0) {
        throw new ServiceError('NOT_FOUND', 'No such reservation', { details: { reservationId } });
      }
      const row = await tx.reservation.findUniqueOrThrow({ where: { id: reservationId } });
      const reservation = reservationFromRow(row);
      const now = new Date();
      const cancelled = applyCancellation(reservation, {
        participantId,
        now: now.toISOString(),
        today: bookingDate(now),
      });
      if (cancelled === reservation) return reservation;

      for (const date of enumerateNights(reservation.checkIn, reservation.checkOut)) {
        await tx.nightInventory.update({
          where: { roomTypeId_date: { roomTypeId: reservation.roomTypeId, date: sqlDate(date) } },
          data: { unitsAvailable: { increment: 1 } },
        });
      }
      await tx.reservation.update({
        where: { id: reservationId },
        data: { status: 'cancelled', cancelledAt: now, refundCents: cancelled.refundCents },
      });
      const accommodation = indexCatalog(await this.getCatalog()).accommodationsById.get(
        reservation.accommodationId,
      );
      if (!accommodation)
        throw new ServiceError('INTERNAL', 'The reservation has no catalog accommodation');
      await this.bumpSearchVersion(tx, accommodation.destinationId);
      return cancelled;
    });
  }

  async listReservations(query: ListReservationsQuery): Promise<Reservation[]> {
    const parsed = listReservationsQuerySchema.safeParse(query);
    if (!parsed.success) throw ServiceError.fromZodError(parsed.error);
    const rows = await this.client.reservation.findMany({
      where: { participantId: parsed.data.participantId },
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
    });
    return rows.map(reservationFromRow);
  }

  private ensureInventory(today: string): Promise<void> {
    if (this.horizon?.today !== today) {
      const ready = this.getCatalog()
        .then(({ roomTypes }) => {
          if (roomTypes.length === 0) {
            throw new Error(
              'The Stopover catalog is empty. Run pnpm --filter @stopover/api db:seed.',
            );
          }
          return topUpInventory(this.client, roomTypes, today);
        })
        .catch((error: unknown) => {
          if (this.horizon?.ready === ready) this.horizon = undefined;
          throw error;
        });
      this.horizon = { today, ready };
    }
    return this.horizon.ready;
  }

  private async bumpSearchVersion(
    tx: Prisma.TransactionClient,
    destinationId: string,
  ): Promise<void> {
    await tx.destination.update({
      where: { id: destinationId },
      data: { searchVersion: { increment: 1 } },
    });
  }
}
