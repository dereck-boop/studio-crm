-- AlterTable
ALTER TABLE "Studio" ADD COLUMN     "depositMinimum" INTEGER NOT NULL DEFAULT 100000;

-- AlterTable
ALTER TABLE "Booking" ADD COLUMN     "timeTbd" BOOLEAN NOT NULL DEFAULT false;

-- Mastering never takes a deposit.
UPDATE "Service" SET "depositPercent" = 0 WHERE "name" ILIKE '%master%';
