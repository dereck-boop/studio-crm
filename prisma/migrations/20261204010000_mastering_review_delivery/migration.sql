-- AlterTable
ALTER TABLE "MasteringOrder" ADD COLUMN     "approvedAt" TIMESTAMP(3),
ADD COLUMN     "approvedBy" TEXT,
ADD COLUMN     "deliveredAt" TIMESTAMP(3),
ADD COLUMN     "deliveryUrl" TEXT,
ADD COLUMN     "reviewSentAt" TIMESTAMP(3),
ADD COLUMN     "reviewUrl" TEXT;
