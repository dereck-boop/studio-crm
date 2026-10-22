-- AlterTable
ALTER TABLE "Artist" ADD COLUMN     "leaderId" TEXT;

-- AlterTable
ALTER TABLE "ArtistMember" ADD COLUMN     "pageToken" TEXT;

-- AlterTable
ALTER TABLE "Project" ADD COLUMN     "artworkUrl" TEXT,
ADD COLUMN     "reviewUrl" TEXT;

-- AlterTable
ALTER TABLE "Track" ADD COLUMN     "lyrics" TEXT,
ADD COLUMN     "reviewUrl" TEXT;

-- CreateTable
CREATE TABLE "BandResource" (
    "id" TEXT NOT NULL,
    "studioId" TEXT NOT NULL,
    "artistId" TEXT,
    "title" TEXT NOT NULL,
    "url" TEXT,
    "body" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "BandResource_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "BandMessage" (
    "id" TEXT NOT NULL,
    "studioId" TEXT NOT NULL,
    "artistId" TEXT NOT NULL,
    "contactId" TEXT,
    "userId" TEXT,
    "body" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "BandMessage_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "BandPageView" (
    "id" TEXT NOT NULL,
    "artistId" TEXT NOT NULL,
    "contactId" TEXT NOT NULL,
    "viewedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "userAgent" TEXT,

    CONSTRAINT "BandPageView_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "BandResource_studioId_artistId_idx" ON "BandResource"("studioId", "artistId");

-- CreateIndex
CREATE INDEX "BandMessage_artistId_createdAt_idx" ON "BandMessage"("artistId", "createdAt");

-- CreateIndex
CREATE INDEX "BandPageView_artistId_contactId_viewedAt_idx" ON "BandPageView"("artistId", "contactId", "viewedAt");

-- CreateIndex
CREATE UNIQUE INDEX "ArtistMember_pageToken_key" ON "ArtistMember"("pageToken");

-- AddForeignKey
ALTER TABLE "Artist" ADD CONSTRAINT "Artist_leaderId_fkey" FOREIGN KEY ("leaderId") REFERENCES "Contact"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BandResource" ADD CONSTRAINT "BandResource_studioId_fkey" FOREIGN KEY ("studioId") REFERENCES "Studio"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BandResource" ADD CONSTRAINT "BandResource_artistId_fkey" FOREIGN KEY ("artistId") REFERENCES "Artist"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BandMessage" ADD CONSTRAINT "BandMessage_studioId_fkey" FOREIGN KEY ("studioId") REFERENCES "Studio"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BandMessage" ADD CONSTRAINT "BandMessage_artistId_fkey" FOREIGN KEY ("artistId") REFERENCES "Artist"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BandMessage" ADD CONSTRAINT "BandMessage_contactId_fkey" FOREIGN KEY ("contactId") REFERENCES "Contact"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BandMessage" ADD CONSTRAINT "BandMessage_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BandPageView" ADD CONSTRAINT "BandPageView_artistId_fkey" FOREIGN KEY ("artistId") REFERENCES "Artist"("id") ON DELETE CASCADE ON UPDATE CASCADE;

