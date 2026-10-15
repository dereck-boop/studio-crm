"use server";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import type { PaymentMethod } from "@prisma/client";
import { db } from "@/lib/db";
import { requireUser } from "@/lib/auth";
import { logActivity } from "@/lib/activity";
import { fmtDate, fmtDateTime, money, toCents } from "@/lib/format";
import { date, int, req, str } from "@/lib/form";
import { balance, createInvoice as create, dueNow, recalcPaid, recalcTotal } from "@/lib/invoices";
import { parseItems } from "@/lib/money";
import { emailBooking } from "@/lib/bookingEmails";
import { sendTemplate } from "@/lib/email";
import { emailFlash } from "@/lib/flash";
import { appUrl } from "@/lib/stripe";
import { resolveClient } from "@/lib/contacts";

const METHODS: PaymentMethod[] = ["STRIPE", "CASH", "CHECK", "BANK_TRANSFER", "VENMO", "PAYPAL", "OTHER"];

async function header(fd: FormData, studioId: string) {
  return {
    contactId: await resolveClient(fd, studioId, "contactId"),
    projectId: str(fd, "projectId"),
    dueDate: date(fd, "dueDate"),
    notes: str(fd, "notes"),
    terms: str(fd, "terms"),
    taxRate: Number(str(fd, "taxRate") ?? 0) || 0,
    discount: toCents(fd.get("discount")) ?? 0,
  };
}

async function own(studioId: string, id: string) {
  const inv = await db.invoice.findFirst({ where: { id, studioId } });
  if (!inv) throw new Error("Invoice not found");
  return inv;
}

export async function createInvoice(fd: FormData) {
  const user = await requireUser();
  const items = parseItems(str(fd, "items"));
  if (!items.length) throw new Error("Add at least one line item");
  const inv = await create(user.studioId, await header(fd, user.studioId), items);
  await logActivity({ studioId: user.studioId, userId: user.id, entityType: "invoice", entityId: inv.id, action: "created", summary: `Created invoice ${inv.number}` });
  redirect(`/invoices/${inv.id}`);
}

export async function updateInvoice(fd: FormData) {
  const user = await requireUser();
  const inv = await own(user.studioId, req(fd, "id"));
  if (inv.status === "VOID") throw new Error("Void invoices can't be edited");
  const items = parseItems(str(fd, "items"));
  if (!items.length) throw new Error("Add at least one line item");
  const data = await header(fd, user.studioId);
  await db.$transaction(async (tx) => {
    await tx.invoiceItem.deleteMany({ where: { invoiceId: inv.id } });
    await tx.invoice.update({ where: { id: inv.id }, data: { ...data, items: { create: items.map((it, i) => ({ ...it, sortOrder: i })) } } });
    await recalcTotal(tx, inv.id);
  });
  revalidatePath(`/invoices/${inv.id}`);
}

export async function markSent(fd: FormData) {
  const user = await requireUser();
  const inv = await own(user.studioId, req(fd, "id"));
  await db.invoice.update({ where: { id: inv.id }, data: { sentAt: inv.sentAt ?? new Date(), status: inv.status === "DRAFT" ? "SENT" : inv.status } });
  revalidatePath(`/invoices/${inv.id}`);
}

export async function voidInvoice(fd: FormData) {
  const user = await requireUser();
  const inv = await own(user.studioId, req(fd, "id"));
  await db.invoice.update({ where: { id: inv.id }, data: { status: "VOID" } });
  await logActivity({ studioId: user.studioId, userId: user.id, entityType: "invoice", entityId: inv.id, action: "voided", summary: `Voided invoice ${inv.number}` });
  revalidatePath(`/invoices/${inv.id}`);
}

/** Emails the invoice (or booking deposit request) to the client and marks it sent. */
export async function emailInvoice(fd: FormData) {
  const user = await requireUser();
  const inv = await db.invoice.findFirst({ where: { id: req(fd, "id"), studioId: user.studioId }, include: { contact: true, depositBooking: true } });
  if (!inv) throw new Error("Invoice not found");
  const to = inv.contact?.email;
  const link = `${appUrl()}/i/${inv.publicToken}`;
  const now = dueNow(inv);
  const result = !to
    ? { sent: false, error: "the client has no email address. Add one to the contact first." }
    : await sendTemplate({
        studioId: user.studioId,
        key: inv.depositBooking ? "deposit_requested" : now.deposit ? "invoice_deposit" : "invoice_sent",
        to,
        userId: user.id,
        entity: { type: "invoice", id: inv.id },
        vars: {
          client_name: inv.contact?.firstName,
          number: inv.number,
          amount: money(now.amount),
          total: money(inv.total),
          due_date: fmtDate(inv.dueDate),
          date: inv.depositBooking ? fmtDate(inv.depositBooking.startsAt) : "",
          link,
        },
      });
  if (result.sent) await db.invoice.update({ where: { id: inv.id }, data: { sentAt: inv.sentAt ?? new Date(), status: inv.status === "DRAFT" ? "SENT" : inv.status } });
  revalidatePath(`/invoices/${inv.id}`);
  redirect(`${str(fd, "back") ?? `/invoices/${inv.id}`}${emailFlash(result, to)}`);
}

/** Ask for a deposit (a % of the total) on the pay link before the rest, or clear it to ask for the full balance. */
export async function setInvoiceDeposit(fd: FormData) {
  const user = await requireUser();
  const inv = await own(user.studioId, req(fd, "id"));
  const percent = fd.get("clear") ? null : int(fd, "depositPercent");
  if (percent != null && (percent < 1 || percent > 99)) throw new Error("Deposit must be between 1% and 99%");
  await db.invoice.update({ where: { id: inv.id }, data: { depositPercent: percent } });
  await logActivity({ studioId: user.studioId, userId: user.id, entityType: "invoice", entityId: inv.id, action: "updated", summary: percent ? `Asked for a ${percent}% deposit on ${inv.number}` : `Removed the deposit on ${inv.number}` });
  revalidatePath(`/invoices/${inv.id}`);
}

export async function recordPayment(fd: FormData) {
  const user = await requireUser();
  const inv = await own(user.studioId, req(fd, "id"));
  const amount = toCents(fd.get("amount"));
  if (!amount || amount <= 0) throw new Error("Enter a payment amount");
  const method = (str(fd, "method") ?? "OTHER") as PaymentMethod;
  const result = await db.$transaction(async (tx) => {
    await tx.payment.create({
      data: {
        studioId: user.studioId,
        invoiceId: inv.id,
        amount,
        method: METHODS.includes(method) ? method : "OTHER",
        receivedAt: date(fd, "receivedAt") ?? new Date(),
        reference: str(fd, "reference"),
      },
    });
    return recalcPaid(tx, inv.id);
  });
  await logActivity({ studioId: user.studioId, userId: user.id, entityType: "invoice", entityId: inv.id, action: "paid", summary: `Recorded ${money(amount)} on ${inv.number}` });
  if (result.confirmedBookingId) await emailBooking(result.confirmedBookingId, "booking_confirmed", user.id);
  revalidatePath(`/invoices/${inv.id}`);
}

export async function deletePayment(fd: FormData) {
  const user = await requireUser();
  const inv = await own(user.studioId, req(fd, "id"));
  const p = await db.payment.findFirst({ where: { id: req(fd, "paymentId"), invoiceId: inv.id } });
  if (!p) return;
  if (p.stripePaymentIntentId) throw new Error("Refund Stripe payments in your Stripe dashboard");
  await db.$transaction(async (tx) => {
    await tx.payment.delete({ where: { id: p.id } });
    await recalcPaid(tx, inv.id);
  });
  await logActivity({ studioId: user.studioId, userId: user.id, entityType: "invoice", entityId: inv.id, action: "payment_removed", summary: `Removed payment of ${money(p.amount)} (${fmtDateTime(p.receivedAt)}) from ${inv.number}` });
  revalidatePath(`/invoices/${inv.id}`);
}

export async function deleteInvoice(fd: FormData) {
  const user = await requireUser();
  const inv = await own(user.studioId, req(fd, "id"));
  if (inv.status !== "DRAFT" || inv.amountPaid > 0) throw new Error("Only unpaid drafts can be deleted. Void it instead.");
  await db.invoice.delete({ where: { id: inv.id } });
  redirect("/invoices");
}

/** Bill a project milestone: draft invoice for its amount, linked back to the milestone. */
export async function invoiceMilestone(fd: FormData) {
  const user = await requireUser();
  const m = await db.milestone.findFirst({ where: { id: req(fd, "milestoneId"), project: { studioId: user.studioId } }, include: { project: true } });
  if (!m || !m.billAmount) throw new Error("Milestone has no bill amount");
  if (m.invoiceId) redirect(`/invoices/${m.invoiceId}`);
  const studio = await db.studio.findUniqueOrThrow({ where: { id: user.studioId } });
  const inv = await create(
    user.studioId,
    { contactId: m.project.clientId, projectId: m.projectId, dueDate: new Date(Date.now() + 14 * 864e5), taxRate: Number(studio.defaultTaxRate) },
    [{ description: `${m.project.name}: ${m.title}`, quantity: 1, unitPrice: m.billAmount, taxable: true }],
  );
  await db.milestone.update({ where: { id: m.id }, data: { invoiceId: inv.id } });
  redirect(`/invoices/${inv.id}`);
}

/** Create (or open) the deposit invoice for a booking. Ensures the booking has a client contact. */
export async function createDepositInvoice(fd: FormData) {
  const user = await requireUser();
  const b = await db.booking.findFirst({ where: { id: req(fd, "bookingId"), studioId: user.studioId }, include: { room: true } });
  if (!b || !b.depositAmount) throw new Error("Set a deposit amount on the booking first");
  if (b.depositInvoiceId) redirect(`/invoices/${b.depositInvoiceId}`);
  let contactId = b.contactId;
  if (!contactId && b.requestEmail) {
    const existing = await db.contact.findFirst({ where: { studioId: user.studioId, email: b.requestEmail } });
    const [firstName, ...rest] = (b.requestName ?? b.requestEmail).split(" ");
    contactId = existing?.id ?? (await db.contact.create({ data: { studioId: user.studioId, firstName: firstName!, lastName: rest.join(" ") || null, email: b.requestEmail, phone: b.requestPhone } })).id;
  }
  const inv = await create(
    user.studioId,
    { contactId, projectId: b.projectId, isDeposit: true, sent: true, dueDate: b.startsAt, terms: "Deposit holds your session date. It is applied to your final invoice." },
    [{ description: `Booking deposit: ${b.title} (${b.room.name}, ${fmtDateTime(b.startsAt)})`, quantity: 1, unitPrice: b.depositAmount, taxable: false }],
  );
  await db.booking.update({ where: { id: b.id }, data: { depositInvoiceId: inv.id, contactId } });
  redirect(`/bookings/${b.id}`);
}
