-- Door guest list, in/out clicker and door discount reasons. Additive only:
-- apply before opening the PR.

-- AlterTable
ALTER TABLE "ticket_order" ADD COLUMN "discountReason" TEXT;

-- CreateTable
CREATE TABLE "door_guest" (
    "id" TEXT NOT NULL,
    "eventId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "note" TEXT,
    "plusOnes" INTEGER NOT NULL DEFAULT 0,
    "arrivedAt" TIMESTAMP(3),
    "plusOnesIn" INTEGER NOT NULL DEFAULT 0,
    "addedByUserId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "door_guest_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "door_headcount_tap" (
    "id" TEXT NOT NULL,
    "eventId" TEXT NOT NULL,
    "delta" INTEGER NOT NULL,
    "userId" TEXT,
    "deviceLabel" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "door_headcount_tap_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "door_guest_eventId_name_idx" ON "door_guest"("eventId", "name");

-- CreateIndex
CREATE INDEX "door_headcount_tap_eventId_idx" ON "door_headcount_tap"("eventId");

-- AddForeignKey
ALTER TABLE "door_guest" ADD CONSTRAINT "door_guest_eventId_fkey" FOREIGN KEY ("eventId") REFERENCES "ticket_event"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "door_headcount_tap" ADD CONSTRAINT "door_headcount_tap_eventId_fkey" FOREIGN KEY ("eventId") REFERENCES "ticket_event"("id") ON DELETE CASCADE ON UPDATE CASCADE;
