-- AlterTable
ALTER TABLE "Booking" ADD COLUMN     "followUpSentAt" TIMESTAMP(3),
ADD COLUMN     "invoiceId" TEXT;

-- AlterTable
ALTER TABLE "Invoice" ADD COLUMN     "depositAppliedToId" TEXT,
ADD COLUMN     "lastReminderAt" TIMESTAMP(3),
ADD COLUMN     "reminderCount" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "remindersPaused" BOOLEAN NOT NULL DEFAULT false;

-- AlterTable
ALTER TABLE "Quote" ADD COLUMN     "acceptedIp" TEXT,
ADD COLUMN     "acceptedName" TEXT,
ADD COLUMN     "acceptedTerms" TEXT,
ADD COLUMN     "reminderSentAt" TIMESTAMP(3),
ADD COLUMN     "sentAt" TIMESTAMP(3);

-- AlterTable
ALTER TABLE "Studio" ADD COLUMN     "autoInvoiceOnAccept" BOOLEAN NOT NULL DEFAULT true,
ADD COLUMN     "invoiceTerms" TEXT,
ADD COLUMN     "paymentInstructions" TEXT,
ADD COLUMN     "policies" TEXT,
ADD COLUMN     "quoteTerms" TEXT,
ADD COLUMN     "reminderDaysBefore" INTEGER NOT NULL DEFAULT 3,
ADD COLUMN     "reminderEveryDays" INTEGER NOT NULL DEFAULT 7;

-- AddForeignKey
ALTER TABLE "Booking" ADD CONSTRAINT "Booking_invoiceId_fkey" FOREIGN KEY ("invoiceId") REFERENCES "Invoice"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Invoice" ADD CONSTRAINT "Invoice_depositAppliedToId_fkey" FOREIGN KEY ("depositAppliedToId") REFERENCES "Invoice"("id") ON DELETE SET NULL ON UPDATE CASCADE;


-- Invoices already overdue when reminders switch on get their first reminder a reminder-cycle later, not on day one.
UPDATE "Invoice" SET "lastReminderAt" = NOW() WHERE "status" IN ('SENT', 'PARTIAL') AND "dueDate" < NOW();
