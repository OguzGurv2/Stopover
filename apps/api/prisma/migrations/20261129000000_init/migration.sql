BEGIN;

CREATE TYPE "ReservationStatus" AS ENUM ('confirmed', 'cancelled');
CREATE TYPE "ExperimentStatus" AS ENUM ('draft', 'running', 'stopped');

CREATE TABLE "Destination" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "country" TEXT NOT NULL,
    "countryCode" TEXT NOT NULL,
    "taxRateBps" INTEGER NOT NULL,
    "summary" TEXT NOT NULL,
    "position" INTEGER NOT NULL,
    "searchVersion" BIGINT NOT NULL DEFAULT 0,

    CONSTRAINT "Destination_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "Accommodation" (
    "id" TEXT NOT NULL,
    "destinationId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "propertyType" TEXT NOT NULL,
    "starRating" INTEGER,
    "neighbourhood" TEXT NOT NULL,
    "description" TEXT NOT NULL,
    "amenities" TEXT[],
    "cancellationPolicy" JSONB NOT NULL,
    "cleaningFeeCents" INTEGER NOT NULL,
    "checkInFrom" TEXT NOT NULL,
    "checkOutUntil" TEXT NOT NULL,
    "ratingAverage" DOUBLE PRECISION,
    "reviewCount" INTEGER NOT NULL,
    "position" INTEGER NOT NULL,

    CONSTRAINT "Accommodation_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "RoomType" (
    "id" TEXT NOT NULL,
    "accommodationId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "description" TEXT NOT NULL,
    "maxGuests" INTEGER NOT NULL,
    "bedConfiguration" TEXT NOT NULL,
    "sizeSqm" INTEGER NOT NULL,
    "baseRateCents" INTEGER NOT NULL,
    "baseInventory" INTEGER NOT NULL,
    "position" INTEGER NOT NULL,

    CONSTRAINT "RoomType_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "Review" (
    "id" TEXT NOT NULL,
    "accommodationId" TEXT NOT NULL,
    "reviewerFirstName" TEXT NOT NULL,
    "travellerType" TEXT NOT NULL,
    "rating" INTEGER NOT NULL,
    "title" TEXT NOT NULL,
    "body" TEXT NOT NULL,
    "stayedIn" TEXT NOT NULL,
    "publishedOn" DATE NOT NULL,
    "position" INTEGER NOT NULL,

    CONSTRAINT "Review_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "NightInventory" (
    "roomTypeId" TEXT NOT NULL,
    "date" DATE NOT NULL,
    "initialUnits" INTEGER NOT NULL,
    "unitsAvailable" INTEGER NOT NULL,
    "rateCents" INTEGER NOT NULL,

    CONSTRAINT "NightInventory_pkey" PRIMARY KEY ("roomTypeId", "date"),
    CONSTRAINT "NightInventory_units_check" CHECK ("unitsAvailable" BETWEEN 0 AND "initialUnits"),
    CONSTRAINT "NightInventory_rate_check" CHECK ("rateCents" > 0)
);

CREATE TABLE "Reservation" (
    "id" UUID NOT NULL,
    "status" "ReservationStatus" NOT NULL,
    "participantId" TEXT NOT NULL,
    "accommodationId" TEXT NOT NULL,
    "roomTypeId" TEXT NOT NULL,
    "accommodationName" TEXT NOT NULL,
    "roomTypeName" TEXT NOT NULL,
    "checkIn" DATE NOT NULL,
    "checkOut" DATE NOT NULL,
    "guests" INTEGER NOT NULL,
    "price" JSONB NOT NULL,
    "cancellationPolicy" JSONB NOT NULL,
    "freeCancellationUntil" DATE,
    "createdAt" TIMESTAMPTZ(3) NOT NULL,
    "cancelledAt" TIMESTAMPTZ(3),
    "refundCents" INTEGER,

    CONSTRAINT "Reservation_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "Reservation_dates_check" CHECK ("checkIn" < "checkOut"),
    CONSTRAINT "Reservation_cancellation_check" CHECK (
        ("status" = 'confirmed' AND "cancelledAt" IS NULL AND "refundCents" IS NULL) OR
        ("status" = 'cancelled' AND "cancelledAt" IS NOT NULL AND "refundCents" IS NOT NULL AND "refundCents" >= 0)
    )
);

CREATE TABLE "IdempotencyKey" (
    "key" TEXT NOT NULL,
    "fingerprint" TEXT NOT NULL,
    "reservationId" UUID NOT NULL,

    CONSTRAINT "IdempotencyKey_pkey" PRIMARY KEY ("key")
);

CREATE TABLE "ProductEvent" (
    "eventId" UUID NOT NULL,
    "source" TEXT NOT NULL,
    "type" TEXT NOT NULL,
    "participantId" TEXT NOT NULL,
    "experimentKey" TEXT,
    "occurredAt" TIMESTAMPTZ(3) NOT NULL,
    "payload" JSONB NOT NULL,

    CONSTRAINT "ProductEvent_pkey" PRIMARY KEY ("eventId")
);

CREATE TABLE "ExperimentOverride" (
    "key" TEXT NOT NULL,
    "status" "ExperimentStatus" NOT NULL,
    "startedAt" TIMESTAMPTZ(3),
    "stoppedAt" TIMESTAMPTZ(3),

    CONSTRAINT "ExperimentOverride_pkey" PRIMARY KEY ("key")
);

CREATE INDEX "Accommodation_destinationId_idx" ON "Accommodation"("destinationId");
CREATE INDEX "RoomType_accommodationId_idx" ON "RoomType"("accommodationId");
CREATE INDEX "Review_accommodationId_publishedOn_id_idx" ON "Review"("accommodationId", "publishedOn", "id");
CREATE INDEX "NightInventory_date_idx" ON "NightInventory"("date");
CREATE INDEX "Reservation_participantId_createdAt_id_idx" ON "Reservation"("participantId", "createdAt", "id");
CREATE INDEX "Reservation_roomTypeId_idx" ON "Reservation"("roomTypeId");
CREATE UNIQUE INDEX "IdempotencyKey_reservationId_key" ON "IdempotencyKey"("reservationId");
CREATE INDEX "ProductEvent_occurredAt_eventId_idx" ON "ProductEvent"("occurredAt", "eventId");
CREATE INDEX "ProductEvent_source_occurredAt_eventId_idx" ON "ProductEvent"("source", "occurredAt", "eventId");
CREATE INDEX "ProductEvent_participantId_occurredAt_eventId_idx" ON "ProductEvent"("participantId", "occurredAt", "eventId");
CREATE INDEX "ProductEvent_experimentKey_occurredAt_eventId_idx" ON "ProductEvent"("experimentKey", "occurredAt", "eventId");

ALTER TABLE "Accommodation" ADD CONSTRAINT "Accommodation_destinationId_fkey" FOREIGN KEY ("destinationId") REFERENCES "Destination"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "RoomType" ADD CONSTRAINT "RoomType_accommodationId_fkey" FOREIGN KEY ("accommodationId") REFERENCES "Accommodation"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "Review" ADD CONSTRAINT "Review_accommodationId_fkey" FOREIGN KEY ("accommodationId") REFERENCES "Accommodation"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "NightInventory" ADD CONSTRAINT "NightInventory_roomTypeId_fkey" FOREIGN KEY ("roomTypeId") REFERENCES "RoomType"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "Reservation" ADD CONSTRAINT "Reservation_accommodationId_fkey" FOREIGN KEY ("accommodationId") REFERENCES "Accommodation"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "Reservation" ADD CONSTRAINT "Reservation_roomTypeId_fkey" FOREIGN KEY ("roomTypeId") REFERENCES "RoomType"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "IdempotencyKey" ADD CONSTRAINT "IdempotencyKey_reservationId_fkey" FOREIGN KEY ("reservationId") REFERENCES "Reservation"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

COMMIT;
