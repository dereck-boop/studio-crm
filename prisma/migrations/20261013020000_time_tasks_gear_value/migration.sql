-- AlterTable
ALTER TABLE "Equipment" ADD COLUMN     "currentValue" INTEGER,
ADD COLUMN     "valuedAt" TIMESTAMP(3);

-- AlterTable
ALTER TABLE "TimeEntry" ADD COLUMN     "timeTaskId" TEXT;

-- CreateTable
CREATE TABLE "TimeTask" (
    "id" TEXT NOT NULL,
    "studioId" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "artistId" TEXT,
    "activity" TEXT NOT NULL DEFAULT 'Mixing',
    "notes" TEXT,
    "billable" BOOLEAN NOT NULL DEFAULT true,
    "createdById" TEXT,
    "doneAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "TimeTask_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "TimeTask_studioId_doneAt_idx" ON "TimeTask"("studioId", "doneAt");

-- CreateIndex
CREATE INDEX "TimeEntry_timeTaskId_idx" ON "TimeEntry"("timeTaskId");

-- AddForeignKey
ALTER TABLE "TimeEntry" ADD CONSTRAINT "TimeEntry_timeTaskId_fkey" FOREIGN KEY ("timeTaskId") REFERENCES "TimeTask"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TimeTask" ADD CONSTRAINT "TimeTask_studioId_fkey" FOREIGN KEY ("studioId") REFERENCES "Studio"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TimeTask" ADD CONSTRAINT "TimeTask_artistId_fkey" FOREIGN KEY ("artistId") REFERENCES "Artist"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TimeTask" ADD CONSTRAINT "TimeTask_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

