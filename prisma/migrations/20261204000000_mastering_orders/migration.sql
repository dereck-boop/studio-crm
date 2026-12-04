-- AlterTable
ALTER TABLE "Studio" ADD COLUMN     "masteringRates" JSONB;

-- CreateTable
CREATE TABLE "MasteringOrder" (
    "id" TEXT NOT NULL,
    "studioId" TEXT NOT NULL,
    "token" TEXT NOT NULL,
    "contactId" TEXT,
    "leadId" TEXT,
    "quoteId" TEXT,
    "invoiceId" TEXT,
    "projectId" TEXT,
    "artist" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "releaseType" TEXT,
    "songCount" INTEGER NOT NULL,
    "altCount" INTEGER NOT NULL DEFAULT 0,
    "formats" TEXT[],
    "rush" BOOLEAN NOT NULL DEFAULT false,
    "deadline" TIMESTAMP(3),
    "mixedBy" TEXT,
    "musicLink" TEXT,
    "notes" TEXT,
    "trusted" BOOLEAN NOT NULL DEFAULT false,
    "tracks" JSONB,
    "references" TEXT,
    "uploadNotes" TEXT,
    "filesLink" TEXT,
    "detailsAt" TIMESTAMP(3),
    "submittedAt" TIMESTAMP(3),
    "fileCount" INTEGER,
    "readyNotifiedAt" TIMESTAMP(3),
    "dropboxPath" TEXT,
    "dropboxRequestId" TEXT,
    "dropboxRequestUrl" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "MasteringOrder_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "MasteringOrder_token_key" ON "MasteringOrder"("token");

-- CreateIndex
CREATE UNIQUE INDEX "MasteringOrder_quoteId_key" ON "MasteringOrder"("quoteId");

-- CreateIndex
CREATE UNIQUE INDEX "MasteringOrder_invoiceId_key" ON "MasteringOrder"("invoiceId");

-- CreateIndex
CREATE INDEX "MasteringOrder_studioId_createdAt_idx" ON "MasteringOrder"("studioId", "createdAt");

-- CreateIndex
CREATE INDEX "MasteringOrder_contactId_idx" ON "MasteringOrder"("contactId");

-- AddForeignKey
ALTER TABLE "MasteringOrder" ADD CONSTRAINT "MasteringOrder_studioId_fkey" FOREIGN KEY ("studioId") REFERENCES "Studio"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MasteringOrder" ADD CONSTRAINT "MasteringOrder_contactId_fkey" FOREIGN KEY ("contactId") REFERENCES "Contact"("id") ON DELETE SET NULL ON UPDATE CASCADE;
