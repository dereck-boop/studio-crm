import type { Prisma } from "@prisma/client";
import { db } from "./db";
import { totals, type LineItem } from "./money";
import { nextNumber } from "./numbering";

type Tx = Prisma.TransactionClient;

/** Recompute an invoice's total from its items. */
export async function recalcTotal(tx: Tx, invoiceId: string) {
  const inv = await tx.invoice.findUniqueOrThrow({ where: { id: invoiceId }, include: { items: true } });
  const t = totals(
    inv.items.map((i) => ({ description: i.description, quantity: Number(i.quantity), unitPrice: i.unitPrice, taxable: i.taxable })),
    Number(inv.taxRate),
    inv.discount,
  );
  await tx.invoice.update({ where: { id: invoiceId }, data: { total: t.total } });
  return recalcPaid(tx, invoiceId);
}

/**
 * Recompute amountPaid and status from payments. Paid deposit invoices confirm their booking.
 * Safe to call repeatedly (webhooks may retry).
 */
export async function recalcPaid(tx: Tx, invoiceId: string) {
  const inv = await tx.invoice.findUniqueOrThrow({ where: { id: invoiceId }, include: { payments: true, depositBooking: true } });
  const paid = inv.payments.reduce((s, p) => s + p.amount - p.refundedAmount, 0);
  let status = inv.status;
  if (status !== "VOID") {
    if (inv.total > 0 && paid >= inv.total) status = "PAID";
    else if (paid > 0) status = "PARTIAL";
    else if (status === "PAID" || status === "PARTIAL") status = inv.sentAt ? "SENT" : "DRAFT";
  }
  const updated = await tx.invoice.update({
    where: { id: invoiceId },
    data: { amountPaid: paid, status, paidAt: status === "PAID" ? inv.paidAt ?? new Date() : null },
  });
  const b = inv.depositBooking;
  // Set when this payment just confirmed a booking, so the caller can email the client.
  let confirmedBookingId: string | null = null;
  if (b && status === "PAID" && !b.depositPaidAt) {
    const confirms = ["REQUESTED", "HOLD"].includes(b.status);
    await tx.booking.update({
      where: { id: b.id },
      data: { depositPaidAt: new Date(), status: confirms ? "CONFIRMED" : b.status },
    });
    if (confirms) confirmedBookingId = b.id;
  }
  return { ...updated, confirmedBookingId };
}

export async function createInvoice(
  studioId: string,
  data: {
    contactId?: string | null;
    projectId?: string | null;
    quoteId?: string | null;
    dueDate?: Date | null;
    notes?: string | null;
    terms?: string | null;
    taxRate?: number;
    discount?: number;
    isDeposit?: boolean;
    sent?: boolean;
  },
  items: LineItem[],
) {
  return db.$transaction(async (tx) => {
    const number = await nextNumber(tx, studioId, "invoice");
    const inv = await tx.invoice.create({
      data: {
        studioId,
        number,
        contactId: data.contactId,
        projectId: data.projectId,
        quoteId: data.quoteId,
        dueDate: data.dueDate,
        notes: data.notes,
        terms: data.terms,
        taxRate: data.taxRate ?? 0,
        discount: data.discount ?? 0,
        isDeposit: data.isDeposit ?? false,
        status: data.sent ? "SENT" : "DRAFT",
        sentAt: data.sent ? new Date() : null,
        items: { create: items.map((it, i) => ({ ...it, sortOrder: i })) },
      },
    });
    await recalcTotal(tx, inv.id);
    return inv;
  });
}

export function balance(inv: { total: number; amountPaid: number }) {
  return Math.max(0, inv.total - inv.amountPaid);
}

/** The deposit an invoice asks for, in cents, or 0 when it asks for the full balance. */
export function depositAmount(inv: { total: number; depositPercent: number | null }) {
  return inv.depositPercent ? Math.round((inv.total * inv.depositPercent) / 100) : 0;
}

/** What the pay link charges now: the unpaid part of the deposit until it's covered, then the remaining balance. */
export function dueNow(inv: { total: number; amountPaid: number; depositPercent: number | null }) {
  const deposit = depositAmount(inv);
  if (deposit && inv.amountPaid < deposit) return { amount: Math.min(balance(inv), deposit - inv.amountPaid), deposit: true };
  return { amount: balance(inv), deposit: false };
}

export function isOverdue(inv: { status: string; dueDate: Date | null }) {
  return ["SENT", "PARTIAL"].includes(inv.status) && !!inv.dueDate && inv.dueDate < new Date();
}
