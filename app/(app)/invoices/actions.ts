"use server";
import { safe } from "@/lib/safeAction";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import type { PaymentMethod } from "@prisma/client";
import { db } from "@/lib/db";
import { afterPayment } from "@/lib/afterPayment";
import { requireRole } from "@/lib/auth";
import { logActivity } from "@/lib/activity";
import { fmtDate, fmtDateTime, fmtTime, fullName, money, parseLocal, toCents } from "@/lib/format";
import { planInvoiceImport } from "@/lib/invoiceImport";
import { WAVE_2026_CSV } from "@/lib/waveInvoices2026";
import { hours, loggedSeconds } from "@/lib/time";
import { date, int, req, str } from "@/lib/form";
import { applyPaidDeposits, balance, createInvoice as create, recalcPaid, recalcTotal, releaseRemovedCredits } from "@/lib/invoices";
import { parseItems } from "@/lib/money";
import { emailBooking } from "@/lib/bookingEmails";
import { sendTemplate } from "@/lib/email";
import { sendInvoiceEmail } from "@/lib/invoiceEmail";
import { clientPageUrl } from "@/lib/clientPage";
import { emailFlash, reviewed } from "@/lib/flash";
import { appUrl } from "@/lib/stripe";
import { resolveClient } from "@/lib/contacts";
import { sessionLine } from "@/lib/bookingPrice";
import { rentalDays } from "@/lib/gear";
import { packageLine, redeemGiftCard, releaseRemovedGiftCards } from "@/lib/packages";
import { onBookingConfirmed } from "@/lib/bookingConfirmed";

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

async function createInvoice(fd: FormData) {
  const user = await requireRole("ADMIN");
  const items = parseItems(str(fd, "items"));
  if (!items.length) throw new Error("Add at least one line item");
  const inv = await create(user.studioId, { ...(await header(fd, user.studioId)), applyDeposits: true }, items);
  await logActivity({ studioId: user.studioId, userId: user.id, entityType: "invoice", entityId: inv.id, action: "created", summary: `Created invoice ${inv.number}` });
  redirect(`/invoices/${inv.id}`);
}

async function updateInvoice(fd: FormData) {
  const user = await requireRole("ADMIN");
  const inv = await own(user.studioId, req(fd, "id"));
  if (inv.status === "VOID") throw new Error("Void invoices can't be edited");
  const items = parseItems(str(fd, "items"));
  if (!items.length) throw new Error("Add at least one line item");
  const data = await header(fd, user.studioId);
  await db.$transaction(async (tx) => {
    await tx.invoiceItem.deleteMany({ where: { invoiceId: inv.id } });
    await tx.invoice.update({ where: { id: inv.id }, data: { ...data, items: { create: items.map((it, i) => ({ ...it, sortOrder: i })) } } });
    await recalcTotal(tx, inv.id);
    await releaseRemovedCredits(tx, inv.id);
    await releaseRemovedGiftCards(tx, inv.id);
  });
  revalidatePath(`/invoices/${inv.id}`);
}

/** Credit any paid booking deposits for this invoice's client or project. */
async function applyDeposits(fd: FormData) {
  const user = await requireRole("ADMIN");
  const inv = await own(user.studioId, req(fd, "id"));
  if (inv.status === "VOID" || inv.isDeposit) throw new Error("Deposits can't be credited on this invoice");
  const applied = await db.$transaction((tx) => applyPaidDeposits(tx, inv.id, { contactId: inv.contactId, projectId: inv.projectId, includeUpcoming: true }));
  if (applied.length) await logActivity({ studioId: user.studioId, userId: user.id, entityType: "invoice", entityId: inv.id, action: "updated", summary: `Credited deposit ${applied.join(", ")} on ${inv.number}` });
  revalidatePath(`/invoices/${inv.id}`);
}

/** Turn the automatic payment reminders off or back on for one invoice. */
async function setReminders(fd: FormData) {
  const user = await requireRole("ADMIN");
  const inv = await own(user.studioId, req(fd, "id"));
  await db.invoice.update({ where: { id: inv.id }, data: { remindersPaused: fd.get("paused") === "1" } });
  revalidatePath(`/invoices/${inv.id}`);
}

async function markSent(fd: FormData) {
  const user = await requireRole("ADMIN");
  const inv = await own(user.studioId, req(fd, "id"));
  await db.invoice.update({ where: { id: inv.id }, data: { sentAt: inv.sentAt ?? new Date(), status: inv.status === "DRAFT" ? "SENT" : inv.status } });
  revalidatePath(`/invoices/${inv.id}`);
}

async function voidInvoice(fd: FormData) {
  const user = await requireRole("ADMIN");
  const inv = await own(user.studioId, req(fd, "id"));
  // A voided bill frees what it billed: credited deposits, sessions, timed work and gift card balances.
  await db.$transaction(async (tx) => {
    await tx.invoice.update({ where: { id: inv.id }, data: { status: "VOID" } });
    await tx.invoice.updateMany({ where: { depositAppliedToId: inv.id }, data: { depositAppliedToId: null } });
    await tx.booking.updateMany({ where: { invoiceId: inv.id }, data: { invoiceId: null } });
    await tx.timeEntry.updateMany({ where: { invoiceItem: { invoiceId: inv.id } }, data: { invoiceItemId: null } });
    await tx.equipmentReservation.updateMany({ where: { invoiceItem: { invoiceId: inv.id } }, data: { invoiceItemId: null } });
    await releaseRemovedGiftCards(tx, inv.id, true);
  });
  await logActivity({ studioId: user.studioId, userId: user.id, entityType: "invoice", entityId: inv.id, action: "voided", summary: `Voided invoice ${inv.number}` });
  revalidatePath(`/invoices/${inv.id}`);
}

/** Takes a gift card's balance off what's owed on this invoice. */
async function applyGiftCard(fd: FormData) {
  const user = await requireRole("ADMIN");
  const inv = await own(user.studioId, req(fd, "id"));
  if (inv.status === "VOID" || inv.status === "PAID") throw new Error("Nothing to pay on this invoice");
  const { amount, card } = await redeemGiftCard(user.studioId, inv.id, req(fd, "code", "Gift card code"));
  await logActivity({ studioId: user.studioId, userId: user.id, entityType: "invoice", entityId: inv.id, action: "updated", summary: `Applied ${money(amount)} from gift card ${card.code} on ${inv.number}` });
  revalidatePath(`/invoices/${inv.id}`);
}

/** Emails the invoice (or booking deposit request) to the client and marks it sent, using the subject and message as reviewed on the page. */
async function emailInvoice(fd: FormData) {
  const user = await requireRole("ADMIN");
  const inv = await own(user.studioId, req(fd, "id"));
  const result = await sendInvoiceEmail(inv.id, user.id, reviewed(fd));
  revalidatePath(`/invoices/${inv.id}`);
  redirect(`${str(fd, "back") ?? `/invoices/${inv.id}`}${emailFlash(result, result.to)}`);
}

/** Ask for a deposit (a % of the total) on the pay link before the rest, or clear it to ask for the full balance. */
async function setInvoiceDeposit(fd: FormData) {
  const user = await requireRole("ADMIN");
  const inv = await own(user.studioId, req(fd, "id"));
  const percent = fd.get("clear") ? null : int(fd, "depositPercent");
  if (percent != null && (percent < 1 || percent > 99)) throw new Error("Deposit must be between 1% and 99%");
  await db.invoice.update({ where: { id: inv.id }, data: { depositPercent: percent } });
  await logActivity({ studioId: user.studioId, userId: user.id, entityType: "invoice", entityId: inv.id, action: "updated", summary: percent ? `Asked for a ${percent}% deposit on ${inv.number}` : `Removed the deposit on ${inv.number}` });
  revalidatePath(`/invoices/${inv.id}`);
}

async function recordPayment(fd: FormData) {
  const user = await requireRole("ADMIN");
  const inv = await own(user.studioId, req(fd, "id"));
  const amount = toCents(fd.get("amount"));
  if (!amount || amount <= 0) throw new Error("Enter a payment amount");
  const method = (str(fd, "method") ?? "OTHER") as PaymentMethod;
  const receivedAt = date(fd, "receivedAt") ?? new Date();
  const result = await db.$transaction(async (tx) => {
    await tx.payment.create({
      data: {
        studioId: user.studioId,
        invoiceId: inv.id,
        amount,
        method: METHODS.includes(method) ? method : "OTHER",
        receivedAt,
        reference: str(fd, "reference"),
      },
    });
    return recalcPaid(tx, inv.id);
  });
  await logActivity({ studioId: user.studioId, userId: user.id, entityType: "invoice", entityId: inv.id, action: "paid", summary: `Recorded ${money(amount)} on ${inv.number}` });
  await afterPayment(inv.id);
  if (result.confirmedBookingId) {
    await emailBooking(result.confirmedBookingId, "booking_confirmed", user.id);
    await onBookingConfirmed(result.confirmedBookingId, user.id);
  }
  if (fd.get("sendReceipt") !== null) {
    const contact = inv.contactId ? await db.contact.findUnique({ where: { id: inv.contactId } }) : null;
    const r = await sendTemplate({
      studioId: user.studioId,
      key: "payment_receipt",
      to: contact?.email,
      userId: user.id,
      entity: { type: "invoice", id: inv.id },
      vars: { client_name: contact?.firstName, number: inv.number, amount: money(amount), balance: money(balance(result)), link: `${appUrl()}/i/${inv.publicToken}`, client_page: await clientPageUrl(inv.contactId) },
    });
    revalidatePath(`/invoices/${inv.id}`);
    redirect(`/invoices/${inv.id}${emailFlash(r, contact?.email)}`);
  }
  revalidatePath(`/invoices/${inv.id}`);
}

async function deletePayment(fd: FormData) {
  const user = await requireRole("ADMIN");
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

async function deleteInvoice(fd: FormData) {
  const user = await requireRole("ADMIN");
  const inv = await own(user.studioId, req(fd, "id"));
  if (inv.status !== "DRAFT" || inv.amountPaid > 0) throw new Error("Only unpaid drafts can be deleted. Void it instead.");
  await db.invoice.delete({ where: { id: inv.id } });
  redirect("/invoices");
}

/** Bill a project milestone: draft invoice for its amount, linked back to the milestone. */
async function invoiceMilestone(fd: FormData) {
  const user = await requireRole("ADMIN");
  const m = await db.milestone.findFirst({ where: { id: req(fd, "milestoneId"), project: { studioId: user.studioId } }, include: { project: true } });
  if (!m || !m.billAmount) throw new Error("Milestone has no bill amount");
  if (m.invoiceId) redirect(`/invoices/${m.invoiceId}`);
  const studio = await db.studio.findUniqueOrThrow({ where: { id: user.studioId } });
  const inv = await create(
    user.studioId,
    { contactId: m.project.clientId, projectId: m.projectId, dueDate: new Date(Date.now() + 14 * 864e5), taxRate: Number(studio.defaultTaxRate), terms: studio.invoiceTerms },
    [{ description: `${m.project.name}: ${m.title}`, quantity: 1, unitPrice: m.billAmount, taxable: true }],
  );
  await db.milestone.update({ where: { id: m.id }, data: { invoiceId: inv.id } });
  redirect(`/invoices/${inv.id}`);
}

/** The booking's client contact, creating one from the online request details if needed. */
async function bookingContact(
  studioId: string,
  b: { contactId: string | null; requestEmail: string | null; requestName: string | null; requestFirstName: string | null; requestLastName: string | null; requestPhone: string | null; requestArtist: string | null; requestSocial: string | null },
) {
  if (b.contactId || !b.requestEmail) return b.contactId;
  const existing = await db.contact.findFirst({ where: { studioId, email: { equals: b.requestEmail, mode: "insensitive" } } });
  if (existing) return existing.id;
  const [first, ...rest] = (b.requestName ?? b.requestEmail).split(" ");
  const notes = [b.requestArtist && `Artist / project: ${b.requestArtist}`, b.requestSocial && `Social: ${b.requestSocial}`].filter(Boolean).join("\n") || null;
  return (await db.contact.create({
    data: { studioId, firstName: b.requestFirstName ?? first!, lastName: b.requestFirstName ? b.requestLastName : rest.join(" ") || null, email: b.requestEmail, phone: b.requestPhone, notes, source: "Booking page" },
  })).id;
}

/** Create (or open) the deposit invoice for a booking. Ensures the booking has a client contact. */
async function createDepositInvoice(fd: FormData) {
  const user = await requireRole("ADMIN");
  const b = await db.booking.findFirst({ where: { id: req(fd, "bookingId"), studioId: user.studioId }, include: { room: true } });
  if (!b || !b.depositAmount) throw new Error("Set a deposit amount on the booking first");
  if (b.depositInvoiceId) redirect(`/invoices/${b.depositInvoiceId}`);
  const contactId = await bookingContact(user.studioId, b);
  const inv = await create(
    user.studioId,
    { contactId, projectId: b.projectId, isDeposit: true, sent: true, dueDate: b.startsAt, terms: "Deposit holds your session date. It is taken off your final invoice." },
    [{ description: `Booking deposit: ${b.title} (${b.room.name}, ${fmtDateTime(b.startsAt)})`, quantity: 1, unitPrice: b.depositAmount, taxable: false }],
  );
  await db.booking.update({ where: { id: b.id }, data: { depositInvoiceId: inv.id, contactId } });
  redirect(`/bookings/${b.id}`);
}

/**
 * Bill a session: a draft invoice priced from the booking (its quoted rate, else the package or
 * studio rate × hours), with the session's paid deposit taken off. The booking is marked billed.
 */
async function invoiceBooking(fd: FormData) {
  const user = await requireRole("ADMIN");
  const b = await db.booking.findFirst({ where: { id: req(fd, "bookingId"), studioId: user.studioId }, include: { room: true, service: true, creditUses: { include: { credit: true } }, reservations: { where: { billable: true, invoiceItemId: null }, include: { equipment: true } } } });
  if (!b) throw new Error("Booking not found");
  if (b.invoiceId) redirect(`/invoices/${b.invoiceId}`);
  const label = `${b.title}: ${b.room.name}, ${fmtDate(b.startsAt)}${b.timeTbd ? "" : `, ${fmtTime(b.startsAt)} to ${fmtTime(b.endsAt)}`}`;
  const { quantity, unitPrice, taxable, total } = sessionLine(b);
  const item = { quantity, unitPrice };
  // Gear rented for the session, at each item's daily rate.
  const days = rentalDays(b);
  const rentals = b.reservations.filter((r) => r.equipment.rentalRate).map((r) => ({ equipmentId: r.equipmentId, item: { description: `Gear rental: ${r.equipment.name} (${days} day${days === 1 ? "" : "s"})`, quantity: days, unitPrice: r.equipment.rentalRate!, taxable } }));
  // Prepaid package days used on this session come off as a credit, never more than the session costs.
  let prepaid = 0;
  const packageItems = b.creditUses.filter((u) => u.credit.kind === "PACKAGE").flatMap((u) => {
    const value = Math.min(total - prepaid, u.amount * (u.credit.dayValue ?? total));
    if (value <= 0) return [];
    prepaid += value;
    return [{ description: `${packageLine(u.credit.code)}: ${u.amount} day${u.amount === 1 ? "" : "s"}`, quantity: 1, unitPrice: -value, taxable }];
  });
  const contactId = await bookingContact(user.studioId, b);
  const studio = user.studio;
  const inv = await create(
    user.studioId,
    { contactId, projectId: b.projectId, dueDate: new Date(Date.now() + 14 * 864e5), taxRate: Number(studio.defaultTaxRate), terms: studio.invoiceTerms, applyDeposits: { bookingIds: [b.id] } },
    [{ description: label, ...item, taxable }, ...rentals.map((r) => r.item), ...packageItems],
  );
  if (rentals.length) {
    const lines = await db.invoiceItem.findMany({ where: { invoiceId: inv.id }, orderBy: { sortOrder: "asc" } });
    await db.$transaction(rentals.map((r, i) => db.equipmentReservation.update({ where: { equipmentId_bookingId: { equipmentId: r.equipmentId, bookingId: b.id } }, data: { invoiceItemId: lines[i + 1]!.id } })));
  }
  await db.booking.update({ where: { id: b.id }, data: { invoiceId: inv.id, contactId } });
  await logActivity({ studioId: user.studioId, userId: user.id, entityType: "invoice", entityId: inv.id, action: "created", summary: `Invoiced session “${b.title}” on ${inv.number}` });
  redirect(`/invoices/${inv.id}`);
}

/** Bill a band/artist's unbilled time: one line per timed task (hours × rate). Entries are marked billed. */
async function invoiceTime(fd: FormData) {
  const user = await requireRole("ADMIN");
  const artist = await db.artist.findFirst({ where: { id: req(fd, "artistId"), studioId: user.studioId } });
  if (!artist) throw new Error("Band / artist not found");
  const rate = toCents(fd.get("rate"));
  if (!rate || rate <= 0) throw new Error("Enter an hourly rate");
  const entries = await db.timeEntry.findMany({
    where: { studioId: user.studioId, billable: true, endedAt: { not: null }, invoiceItemId: null, timeTask: { artistId: artist.id, billable: true } },
    include: { timeTask: true },
    orderBy: { startedAt: "asc" },
  });
  if (!entries.length) throw new Error("No unbilled time for this band / artist");
  const groups = new Map<string, typeof entries>();
  for (const e of entries) groups.set(e.timeTaskId!, [...(groups.get(e.timeTaskId!) ?? []), e]);
  const lines = [...groups.values()].map((list) => {
    const t = list[0]!.timeTask!;
    const secs = loggedSeconds(list);
    return { ids: list.map((e) => e.id), item: { description: `${t.title} (${t.activity}, ${hours(secs)})`, quantity: Math.max(0.01, Math.round((secs / 3600) * 100) / 100), unitPrice: rate, taxable: true } };
  });
  const contactId = await resolveClient(fd, user.studioId, "contactId");
  const inv = await create(
    user.studioId,
    { contactId, projectId: str(fd, "projectId"), dueDate: new Date(Date.now() + 14 * 864e5), taxRate: Number(user.studio.defaultTaxRate), terms: user.studio.invoiceTerms, applyDeposits: true },
    lines.map((l) => l.item),
  );
  const items = await db.invoiceItem.findMany({ where: { invoiceId: inv.id }, orderBy: { sortOrder: "asc" } });
  await db.$transaction(lines.map((l, i) => db.timeEntry.updateMany({ where: { id: { in: l.ids } }, data: { invoiceItemId: items[i]!.id, rate } })));
  await logActivity({ studioId: user.studioId, userId: user.id, entityType: "invoice", entityId: inv.id, action: "created", summary: `Invoiced ${hours(lines.reduce((s, l) => s + l.item.quantity * 3600, 0))} of time for ${artist.name} on ${inv.number}` });
  redirect(`/invoices/${inv.id}`);
}

/**
 * Imports paid invoice history (date, customer, amount paid) from another app's CSV export. Each row
 * becomes a paid invoice with one payment on that date, so it counts in revenue, profit and Tax Time.
 * Nothing is emailed: the invoices are never marked sent and reminders are paused. Rows already
 * imported (same invoice number, or same day, client and amount) are skipped, so re-running is safe.
 */
async function importInvoices(fd: FormData) {
  const user = await requireRole("ADMIN");
  const bundled = str(fd, "bundled") === "wave2026";
  const file = fd.get("file");
  if (!bundled && (!(file instanceof File) || file.size === 0)) throw new Error("Choose a CSV file to import");
  const fileName = bundled ? "Wave 2026 invoices" : (file as File).name;
  const year = Number(str(fd, "year")) || null;
  const source = str(fd, "source") || "Wave";
  const plan = planInvoiceImport(bundled ? WAVE_2026_CSV : await (file as File).text(), { year });
  const c = plan.columns;
  if (c.date < 0 || c.customer < 0 || c.amount < 0) throw new Error("The file needs a header row with date, customer and amount (or total) columns");

  const sid = user.studioId;
  const prefix = `${source.toUpperCase().replace(/[^A-Z0-9]+/g, "")}-`;
  const [contacts, artists, earlier] = await Promise.all([
    db.contact.findMany({ where: { studioId: sid }, select: { id: true, firstName: true, lastName: true, email: true } }),
    db.artist.findMany({ where: { studioId: sid, members: { some: {} } }, select: { name: true, members: { select: { contactId: true }, take: 1 } } }),
    db.invoice.findMany({ where: { studioId: sid, number: { startsWith: prefix } }, select: { number: true, contactId: true, issueDate: true, total: true } }),
  ]);
  const byEmail = new Map(contacts.filter((c) => c.email).map((c) => [c.email!.toLowerCase(), c.id]));
  // A band or artist name bills to the act's first member; a person's name to that contact.
  const byName = new Map([...artists.map((a) => [a.name.toLowerCase(), a.members[0]!.contactId] as const), ...contacts.map((c) => [fullName(c).toLowerCase(), c.id] as const)]);
  const taken = new Set(earlier.map((i) => i.number));
  const seen = new Set(earlier.map((i) => `${i.contactId}|${i.issueDate.toISOString()}|${i.total}`));

  let added = 0, already = 0, newContacts = 0, sum = 0;
  for (const r of plan.rows) {
    const key = r.customer.toLowerCase();
    let contactId = (r.email && byEmail.get(r.email)) || byName.get(key);
    const day = parseLocal(r.date)!;
    if (r.number && taken.has(prefix + r.number)) { already++; continue; }
    if (contactId && seen.has(`${contactId}|${day.toISOString()}|${r.amount}`)) { already++; continue; }
    if (!contactId) {
      // Unknown customer: add them as a contact (first word = first name, like the contacts import).
      const [first = r.customer, ...rest] = r.customer.split(" ");
      const created = await db.contact.create({ data: { studioId: sid, firstName: first, lastName: rest.join(" ") || null, email: r.email, source: `Imported from ${source}` } });
      contactId = created.id;
      byName.set(key, created.id);
      if (r.email) byEmail.set(r.email, created.id);
      newContacts++;
    }
    let number = prefix + (r.number ?? r.date.replace(/-/g, ""));
    for (let n = 2; taken.has(number); n++) number = `${prefix}${r.number ?? r.date.replace(/-/g, "")}-${n}`;
    taken.add(number);
    seen.add(`${contactId}|${day.toISOString()}|${r.amount}`);
    await db.invoice.create({
      data: {
        studioId: sid, number, status: "PAID", contactId, issueDate: day, paidAt: day, total: r.amount, amountPaid: r.amount,
        remindersPaused: true, notes: `Imported from ${source}${r.number ? ` (invoice ${r.number})` : ""}.`,
        items: { create: [{ description: `${source} invoice${r.number ? ` ${r.number}` : ""}`, unitPrice: r.amount, taxable: false }] },
        payments: { create: [{ studioId: sid, amount: r.amount, method: "OTHER", receivedAt: day, reference: `${source}${r.number ? ` ${r.number}` : ""}`, notes: `Imported from ${source}` }] },
      },
    });
    added++;
    sum += r.amount;
  }
  if (added) await logActivity({ studioId: sid, userId: user.id, entityType: "invoice", entityId: "import", action: "imported", summary: `Imported ${added} paid invoices (${money(sum)}) from ${fileName}` });
  revalidatePath("/invoices");
  revalidatePath("/dashboard");
  const s = plan.skipped;
  redirect(`/invoices/import?added=${added}&total=${sum}&contacts=${newContacts}&already=${already}&unpaid=${s.unpaid}&otherYear=${s.otherYear}&repeat=${s.repeat}&noDate=${s.noDate}&noCustomer=${s.noCustomer}`);
}

// Thrown errors show as a message on the page instead of a crash screen.
const createInvoiceAction = safe(createInvoice);
const updateInvoiceAction = safe(updateInvoice);
const applyDepositsAction = safe(applyDeposits);
const setRemindersAction = safe(setReminders);
const markSentAction = safe(markSent);
const voidInvoiceAction = safe(voidInvoice);
const applyGiftCardAction = safe(applyGiftCard);
const emailInvoiceAction = safe(emailInvoice);
const setInvoiceDepositAction = safe(setInvoiceDeposit);
const recordPaymentAction = safe(recordPayment);
const deletePaymentAction = safe(deletePayment);
const deleteInvoiceAction = safe(deleteInvoice);
const invoiceMilestoneAction = safe(invoiceMilestone);
const createDepositInvoiceAction = safe(createDepositInvoice);
const invoiceBookingAction = safe(invoiceBooking);
const invoiceTimeAction = safe(invoiceTime);
const importInvoicesAction = safe(importInvoices);
export { createInvoiceAction as createInvoice, updateInvoiceAction as updateInvoice, applyDepositsAction as applyDeposits, setRemindersAction as setReminders, markSentAction as markSent, voidInvoiceAction as voidInvoice, applyGiftCardAction as applyGiftCard, emailInvoiceAction as emailInvoice, setInvoiceDepositAction as setInvoiceDeposit, recordPaymentAction as recordPayment, deletePaymentAction as deletePayment, deleteInvoiceAction as deleteInvoice, invoiceMilestoneAction as invoiceMilestone, createDepositInvoiceAction as createDepositInvoice, invoiceBookingAction as invoiceBooking, invoiceTimeAction as invoiceTime, importInvoicesAction as importInvoices };
