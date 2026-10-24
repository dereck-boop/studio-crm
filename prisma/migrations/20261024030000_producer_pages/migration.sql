-- AlterTable
ALTER TABLE "Artist" ADD COLUMN     "referrerId" TEXT;

-- AlterTable
ALTER TABLE "Contact" ADD COLUMN     "producerPageOpenedAt" TIMESTAMP(3),
ADD COLUMN     "producerPageToken" TEXT,
ADD COLUMN     "producerPageVisits" INTEGER NOT NULL DEFAULT 0;

-- AlterTable
ALTER TABLE "Project" ADD COLUMN     "referrerId" TEXT;

-- CreateIndex
CREATE INDEX "Artist_referrerId_idx" ON "Artist"("referrerId");

-- CreateIndex
CREATE UNIQUE INDEX "Contact_producerPageToken_key" ON "Contact"("producerPageToken");

-- AddForeignKey
ALTER TABLE "Artist" ADD CONSTRAINT "Artist_referrerId_fkey" FOREIGN KEY ("referrerId") REFERENCES "Contact"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Project" ADD CONSTRAINT "Project_referrerId_fkey" FOREIGN KEY ("referrerId") REFERENCES "Contact"("id") ON DELETE SET NULL ON UPDATE CASCADE;

