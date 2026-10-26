"use server";
import { safe } from "@/lib/safeAction";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { db } from "@/lib/db";
import { requireRole } from "@/lib/auth";
import { logActivity } from "@/lib/activity";
import { money, toCents } from "@/lib/format";
import { date, int, req, str } from "@/lib/form";
import { resolveClient } from "@/lib/contacts";
import { createInvoice } from "@/lib/invoices";
import { newCode, remaining, expired } from "@/lib/packages";
import { sendTemplate } from "@/lib/email";
import { emailFlash } from "@/lib/flash";
import { appUrl } from "@/lib/stripe";

/** A day package (prepaid studio days) or a gift card (dollar value), with an invoice for the buyer. */
async function createCredit(fd: FormData) {
  const user = await requireRole("ADMIN");
  const kind = str(fd, "kind") === "GIFT" ? "GIFT" : "PACKAGE";
  const contactId = await resolveClient(fd, user.studioId, "contactId");
  const total = kind === "PACKAGE" ? int(fd, "days") ?? 0 : toCents(fd.get("value")) ?? 0;
  if (total <= 0) throw new Error(kind === "PACKAGE" ? "How many days are in the package?" : "What is the gift card worth?");
  const price = toCents(fd.get("price")) ?? (kind === "GIFT" ? total : 0);
  const title = str(fd, "title") ?? (kind === "PACKAGE" ? `${total}-day studio package` : `${money(total)} gift card`);
  const credit = await db.credit.create({
    data: {
      studioId: user.studioId,
      kind,
      code: newCode(user.studio.name),
      title,
      total,
      price,
      dayValue: kind === "PACKAGE" ? toCents(fd.get("dayValue")) ?? (total ? Math.round(price / total) : null) : null,
      contactId,
      buyerName: str(fd, "buyerName"),
      recipientName: str(fd, "recipientName"),
      recipientEmail: str(fd, "recipientEmail")?.toLowerCase() ?? null,
      expiresAt: date(fd, "expiresAt"),
      notes: str(fd, "notes"),
    },
  });
  if (fd.get("makeInvoice") !== null && price > 0) {
    const inv = await createInvoice(
      user.studioId,
      { contactId, dueDate: new Date(Date.now() + 7 * 864e5), terms: kind === "PACKAGE" ? `Prepaid days are used one per session${credit.expiresAt ? ` and expire ${credit.expiresAt.toISOString().slice(0, 10)}` : ""}. Not refundable once used.` : "Gift cards can be used toward any session or service." },
      [{ description: `${title} (${credit.code})`, quantity: 1, unitPrice: price, taxable: false }],
    );
    await db.credit.update({ where: { id: credit.id }, data: { saleInvoiceId: inv.id } });
  }
  await logActivity({ studioId: user.studioId, userId: user.id, entityType: "credit", entityId: credit.id, action: "created", summary: `Created ${title} ${credit.code}` });
  redirect(`/packages/${credit.id}`);
}

async function own(studioId: string, id: string) {
  const c = await db.credit.findFirst({ where: { id, studioId }, include: { uses: true } });
  if (!c) throw new Error("Not found");
  return c;
}

async function updateCredit(fd: FormData) {
  const user = await requireRole("ADMIN");
  const c = await own(user.studioId, req(fd, "id"));
  await db.credit.update({
    where: { id: c.id },
    data: { title: req(fd, "title", "Name"), expiresAt: date(fd, "expiresAt"), notes: str(fd, "notes"), recipientName: str(fd, "recipientName"), recipientEmail: str(fd, "recipientEmail")?.toLowerCase() ?? null, contactId: await resolveClient(fd, user.studioId, "contactId") },
  });
  revalidatePath(`/packages/${c.id}`);
}

async function deleteCredit(fd: FormData) {
  const user = await requireRole("ADMIN");
  const c = await own(user.studioId, req(fd, "id"));
  if (c.uses.length) throw new Error("It's been used; it can't be deleted. Set an expiry date instead.");
  await db.credit.delete({ where: { id: c.id } });
  redirect("/packages");
}

/** Record use that happened outside a booking or invoice (e.g. a day used before the CRM). */
async function addManualUse(fd: FormData) {
  const user = await requireRole("ADMIN");
  const c = await own(user.studioId, req(fd, "id"));
  const amount = c.kind === "PACKAGE" ? int(fd, "amount") ?? 1 : toCents(fd.get("amount")) ?? 0;
  if (amount <= 0 || amount > remaining(c)) throw new Error("That's more than is left");
  await db.creditUse.create({ data: { creditId: c.id, amount, note: str(fd, "note") ?? "Used" } });
  revalidatePath(`/packages/${c.id}`);
}

async function undoUse(fd: FormData) {
  const user = await requireRole("ADMIN");
  const u = await db.creditUse.findFirst({ where: { id: req(fd, "useId"), credit: { studioId: user.studioId } }, include: { credit: true } });
  if (!u) return;
  if (u.invoiceId) throw new Error("Remove the gift card line from the invoice instead");
  await db.creditUse.delete({ where: { id: u.id } });
  revalidatePath(`/packages/${u.creditId}`);
  if (u.bookingId) revalidatePath(`/bookings/${u.bookingId}`);
  const back = str(fd, "back");
  if (back) redirect(back);
}

/** Use one day of a client's package on a booking. */
async function usePackageDay(fd: FormData) {
  const user = await requireRole("ADMIN");
  const c = await own(user.studioId, req(fd, "creditId"));
  const b = await db.booking.findFirst({ where: { id: req(fd, "bookingId"), studioId: user.studioId } });
  if (!b) throw new Error("Booking not found");
  if (remaining(c) < 1 || expired(c)) throw new Error("No days left on that package");
  await db.creditUse.create({ data: { creditId: c.id, amount: 1, bookingId: b.id, note: b.title } });
  await logActivity({ studioId: user.studioId, userId: user.id, entityType: "booking", entityId: b.id, action: "updated", summary: `Used a package day (${c.code}) for “${b.title}”` });
  revalidatePath(`/bookings/${b.id}`);
}

/** Emails the gift card (a printable page with the code) to the person it's for, or the buyer. */
async function emailGiftCard(fd: FormData) {
  const user = await requireRole("ADMIN");
  const c = await db.credit.findFirst({ where: { id: req(fd, "id"), studioId: user.studioId }, include: { contact: true } });
  if (!c) throw new Error("Not found");
  const to = c.recipientEmail ?? c.contact?.email;
  const r = await sendTemplate({
    studioId: user.studioId,
    key: "gift_card",
    to,
    userId: user.id,
    entity: { type: "credit", id: c.id },
    vars: { client_name: c.recipientName?.split(" ")[0] ?? c.contact?.firstName, from: c.buyerName ?? (c.contact ? c.contact.firstName : ""), amount: c.kind === "GIFT" ? money(c.total) : `${c.total} studio day${c.total === 1 ? "" : "s"}`, code: c.code, link: `${appUrl()}/gift/${c.code}`, booking_link: `${appUrl()}/book/${user.studio.slug}` },
  });
  redirect(`/packages/${c.id}${emailFlash(r, to)}`);
}

// Thrown errors show as a message on the page instead of a crash screen.
const createCreditAction = safe(createCredit);
const updateCreditAction = safe(updateCredit);
const deleteCreditAction = safe(deleteCredit);
const addManualUseAction = safe(addManualUse);
const undoUseAction = safe(undoUse);
const usePackageDayAction = safe(usePackageDay);
const emailGiftCardAction = safe(emailGiftCard);
export { createCreditAction as createCredit, updateCreditAction as updateCredit, deleteCreditAction as deleteCredit, addManualUseAction as addManualUse, undoUseAction as undoUse, usePackageDayAction as usePackageDay, emailGiftCardAction as emailGiftCard };
