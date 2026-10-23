-- AlterTable
ALTER TABLE "Project" ADD COLUMN     "didMaster" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "didMix" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "didTrack" BOOLEAN NOT NULL DEFAULT false;

-- AlterTable
ALTER TABLE "Studio" ADD COLUMN     "creditName" TEXT;

