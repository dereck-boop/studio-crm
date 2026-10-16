-- CreateTable
CREATE TABLE "InvoiceView" (
    "id" TEXT NOT NULL,
    "invoiceId" TEXT NOT NULL,
    "viewedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "userAgent" TEXT,

    CONSTRAINT "InvoiceView_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "InvoiceView_invoiceId_viewedAt_idx" ON "InvoiceView"("invoiceId", "viewedAt");

-- AddForeignKey
ALTER TABLE "InvoiceView" ADD CONSTRAINT "InvoiceView_invoiceId_fkey" FOREIGN KEY ("invoiceId") REFERENCES "Invoice"("id") ON DELETE CASCADE ON UPDATE CASCADE;
