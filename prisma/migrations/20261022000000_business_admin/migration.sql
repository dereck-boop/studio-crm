-- Business admin tools: expenses, deadlines, agreements, splits, packages, cancellations, questionnaires, archives, two-step login, Google Calendar
-- AlterEnum
ALTER TYPE "BookingStatus" ADD VALUE 'NO_SHOW';

-- AlterTable
ALTER TABLE "Booking" ADD COLUMN     "cancelNoticeHours" INTEGER,
ADD COLUMN     "cancelReason" TEXT,
ADD COLUMN     "cancelledAt" TIMESTAMP(3),
ADD COLUMN     "feeInvoiceId" TEXT,
ADD COLUMN     "googleEventId" TEXT,
ADD COLUMN     "intakeAnsweredAt" TIMESTAMP(3),
ADD COLUMN     "intakeAnswers" JSONB,
ADD COLUMN     "intakeSentAt" TIMESTAMP(3),
ADD COLUMN     "intakeToken" TEXT,
ADD COLUMN     "rescheduleCount" INTEGER NOT NULL DEFAULT 0;

-- AlterTable
ALTER TABLE "Contact" ADD COLUMN     "source" TEXT,
ADD COLUMN     "w9ReceivedAt" TIMESTAMP(3);

-- AlterTable
ALTER TABLE "EquipmentCheckout" ADD COLUMN     "outTo" TEXT;

-- AlterTable
ALTER TABLE "Event" ADD COLUMN     "checkInSentAt" TIMESTAMP(3);

-- AlterTable
ALTER TABLE "Invoice" ADD COLUMN     "depositForfeited" BOOLEAN NOT NULL DEFAULT false;

-- AlterTable
ALTER TABLE "Payment" ADD COLUMN     "feeAmount" INTEGER;

-- AlterTable
ALTER TABLE "Project" ADD COLUMN     "archiveLocation" TEXT,
ADD COLUMN     "archiveNoticeAt" TIMESTAMP(3),
ADD COLUMN     "archivedAt" TIMESTAMP(3),
ADD COLUMN     "deliveredAt" TIMESTAMP(3),
ADD COLUMN     "keepFilesUntil" TIMESTAMP(3),
ADD COLUMN     "wrapUpSentAt" TIMESTAMP(3);

-- AlterTable
ALTER TABLE "Studio" ADD COLUMN     "agreementOnConfirm" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "agreementText" TEXT,
ADD COLUMN     "backupWeekly" BOOLEAN NOT NULL DEFAULT true,
ADD COLUMN     "contractorThreshold" INTEGER NOT NULL DEFAULT 200000,
ADD COLUMN     "fileRetentionMonths" INTEGER NOT NULL DEFAULT 12,
ADD COLUMN     "googleCalendarId" TEXT,
ADD COLUMN     "googleEmail" TEXT,
ADD COLUMN     "googleRefreshToken" TEXT,
ADD COLUMN     "googleSyncedAt" TIMESTAMP(3),
ADD COLUMN     "intakeOnConfirm" BOOLEAN NOT NULL DEFAULT true,
ADD COLUMN     "lastBackupAt" TIMESTAMP(3),
ADD COLUMN     "lateCancelFeePercent" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "lateCancelHours" INTEGER NOT NULL DEFAULT 48,
ADD COLUMN     "noShowFeePercent" INTEGER NOT NULL DEFAULT 100,
ADD COLUMN     "reviewUrl" TEXT,
ADD COLUMN     "taxSetAsidePercent" INTEGER NOT NULL DEFAULT 25;

-- AlterTable
ALTER TABLE "Track" ADD COLUMN     "isrc" TEXT;

-- AlterTable
ALTER TABLE "User" ADD COLUMN     "recoveryCodes" TEXT[],
ADD COLUMN     "totpEnabledAt" TIMESTAMP(3),
ADD COLUMN     "totpSecret" TEXT;

-- CreateTable
CREATE TABLE "TrackCredit" (
    "id" TEXT NOT NULL,
    "trackId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "role" TEXT NOT NULL,
    "sortOrder" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "TrackCredit_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "TrackSplit" (
    "id" TEXT NOT NULL,
    "trackId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "email" TEXT,
    "role" TEXT NOT NULL DEFAULT 'Writer',
    "percent" DECIMAL(5,2) NOT NULL,
    "pro" TEXT,
    "ipi" TEXT,
    "publisher" TEXT,
    "token" TEXT NOT NULL,
    "sentAt" TIMESTAMP(3),
    "signedAt" TIMESTAMP(3),
    "signedName" TEXT,
    "signedIp" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "TrackSplit_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Expense" (
    "id" TEXT NOT NULL,
    "studioId" TEXT NOT NULL,
    "date" TIMESTAMP(3) NOT NULL,
    "vendor" TEXT NOT NULL,
    "category" TEXT NOT NULL,
    "amount" INTEGER NOT NULL,
    "paidWith" TEXT,
    "description" TEXT,
    "projectId" TEXT,
    "payeeId" TEXT,
    "repeatMonthly" BOOLEAN NOT NULL DEFAULT false,
    "repeatOfId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Expense_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ExpenseReceipt" (
    "expenseId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "mimeType" TEXT NOT NULL,
    "data" BYTEA NOT NULL,

    CONSTRAINT "ExpenseReceipt_pkey" PRIMARY KEY ("expenseId")
);

-- CreateTable
CREATE TABLE "Deadline" (
    "id" TEXT NOT NULL,
    "studioId" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "category" TEXT NOT NULL DEFAULT 'Other',
    "dueDate" TIMESTAMP(3) NOT NULL,
    "repeat" TEXT NOT NULL DEFAULT 'yearly',
    "remindDays" INTEGER NOT NULL DEFAULT 7,
    "notes" TEXT,
    "lastRemindedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Deadline_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Agreement" (
    "id" TEXT NOT NULL,
    "studioId" TEXT NOT NULL,
    "contactId" TEXT,
    "bookingId" TEXT,
    "projectId" TEXT,
    "title" TEXT NOT NULL,
    "body" TEXT NOT NULL,
    "token" TEXT NOT NULL,
    "sentAt" TIMESTAMP(3),
    "viewedAt" TIMESTAMP(3),
    "signedAt" TIMESTAMP(3),
    "signedName" TEXT,
    "signedIp" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Agreement_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Credit" (
    "id" TEXT NOT NULL,
    "studioId" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "total" INTEGER NOT NULL,
    "price" INTEGER NOT NULL,
    "dayValue" INTEGER,
    "contactId" TEXT,
    "buyerName" TEXT,
    "recipientName" TEXT,
    "recipientEmail" TEXT,
    "saleInvoiceId" TEXT,
    "expiresAt" TIMESTAMP(3),
    "notes" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Credit_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CreditUse" (
    "id" TEXT NOT NULL,
    "creditId" TEXT NOT NULL,
    "amount" INTEGER NOT NULL,
    "bookingId" TEXT,
    "invoiceId" TEXT,
    "note" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "CreditUse_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "TrackCredit_trackId_idx" ON "TrackCredit"("trackId");

-- CreateIndex
CREATE UNIQUE INDEX "TrackSplit_token_key" ON "TrackSplit"("token");

-- CreateIndex
CREATE INDEX "TrackSplit_trackId_idx" ON "TrackSplit"("trackId");

-- CreateIndex
CREATE INDEX "Expense_studioId_date_idx" ON "Expense"("studioId", "date");

-- CreateIndex
CREATE INDEX "Deadline_studioId_dueDate_idx" ON "Deadline"("studioId", "dueDate");

-- CreateIndex
CREATE UNIQUE INDEX "Agreement_token_key" ON "Agreement"("token");

-- CreateIndex
CREATE INDEX "Agreement_studioId_createdAt_idx" ON "Agreement"("studioId", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "Credit_code_key" ON "Credit"("code");

-- CreateIndex
CREATE UNIQUE INDEX "Credit_saleInvoiceId_key" ON "Credit"("saleInvoiceId");

-- CreateIndex
CREATE INDEX "Credit_studioId_createdAt_idx" ON "Credit"("studioId", "createdAt");

-- CreateIndex
CREATE INDEX "CreditUse_creditId_idx" ON "CreditUse"("creditId");

-- CreateIndex
CREATE UNIQUE INDEX "Booking_intakeToken_key" ON "Booking"("intakeToken");

-- AddForeignKey
ALTER TABLE "Booking" ADD CONSTRAINT "Booking_feeInvoiceId_fkey" FOREIGN KEY ("feeInvoiceId") REFERENCES "Invoice"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TrackCredit" ADD CONSTRAINT "TrackCredit_trackId_fkey" FOREIGN KEY ("trackId") REFERENCES "Track"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TrackSplit" ADD CONSTRAINT "TrackSplit_trackId_fkey" FOREIGN KEY ("trackId") REFERENCES "Track"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Expense" ADD CONSTRAINT "Expense_studioId_fkey" FOREIGN KEY ("studioId") REFERENCES "Studio"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Expense" ADD CONSTRAINT "Expense_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "Project"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Expense" ADD CONSTRAINT "Expense_payeeId_fkey" FOREIGN KEY ("payeeId") REFERENCES "Contact"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ExpenseReceipt" ADD CONSTRAINT "ExpenseReceipt_expenseId_fkey" FOREIGN KEY ("expenseId") REFERENCES "Expense"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Deadline" ADD CONSTRAINT "Deadline_studioId_fkey" FOREIGN KEY ("studioId") REFERENCES "Studio"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Agreement" ADD CONSTRAINT "Agreement_studioId_fkey" FOREIGN KEY ("studioId") REFERENCES "Studio"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Agreement" ADD CONSTRAINT "Agreement_contactId_fkey" FOREIGN KEY ("contactId") REFERENCES "Contact"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Agreement" ADD CONSTRAINT "Agreement_bookingId_fkey" FOREIGN KEY ("bookingId") REFERENCES "Booking"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Agreement" ADD CONSTRAINT "Agreement_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "Project"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Credit" ADD CONSTRAINT "Credit_studioId_fkey" FOREIGN KEY ("studioId") REFERENCES "Studio"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Credit" ADD CONSTRAINT "Credit_contactId_fkey" FOREIGN KEY ("contactId") REFERENCES "Contact"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Credit" ADD CONSTRAINT "Credit_saleInvoiceId_fkey" FOREIGN KEY ("saleInvoiceId") REFERENCES "Invoice"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CreditUse" ADD CONSTRAINT "CreditUse_creditId_fkey" FOREIGN KEY ("creditId") REFERENCES "Credit"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CreditUse" ADD CONSTRAINT "CreditUse_bookingId_fkey" FOREIGN KEY ("bookingId") REFERENCES "Booking"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CreditUse" ADD CONSTRAINT "CreditUse_invoiceId_fkey" FOREIGN KEY ("invoiceId") REFERENCES "Invoice"("id") ON DELETE SET NULL ON UPDATE CASCADE;

