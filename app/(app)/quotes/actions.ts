"use server";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import type { QuoteStatus } from "@prisma/client";
import { db } from "@/lib/db";
import { requireUser } from "@/lib/auth";
import { logActivity } from "@/lib/activity";
import { money, toCents } from "@/lib/format";
import { date, req, str } from "@/lib/form";
import { createInvoice } from "@/lib/invoices";
import { fromRows, parseItems, totals } from "@/lib/money";
import { nextNumber } from "@/lib/numbering";
import { resolveClient } from "@/lib/contacts";
import { sendTemplate } from "@/lib/email";
import { emailFlash } from "@/lib/flash";
import { appUrl } from "@/lib/stripe";

async function fields(fd: FormData, studioId: string) {
  return {
    contactId: await resolveClient(fd, studioId, "contactId"),
    projectId: str(fd, "projectId"),
    validUntil: date(fd, "validUntil"),
    notes: str(fd, "notes"),
    terms: str(fd, "terms"),
    taxRate: Number(str(fd, "taxRate") ?? 0) || 0,
    discount: toCents(fd.get("discount")) ?? 0,
  };
}

export async function createQuote(fd: FormData) {
  const user = await requireUser();
  const items = parseItems(str(fd, "items"));
  if (!items.length) throw new Error("Add at least one line item");
  const data = await fields(fd, user.studioId);
  const q = await db.$transaction(async (tx) =>
    tx.quote.create({
      data: {
        studioId: user.studioId,
        number: await nextNumber(tx, user.studioId, "quote"),
        ...data,
        items: { create: items.map((it, i) => ({ ...it, sortOrder: i })) },
      },
    }),
  );
  await logActivity({ studioId: user.studioId, userId: user.id, entityType: "quote", entityId: q.id, action: "created", summary: `Created quote ${q.number}` });
  redirect(`/quotes/${q.id}`);
}

export async function updateQuote(fd: FormData) {
  const user = await requireUser();
  const id = req(fd, "id");
  const items = parseItems(str(fd, "items"));
  if (!items.length) throw new Error("Add at least one line item");
  const q = await db.quote.findFirst({ where: { id, studioId: user.studioId } });
  if (!q) throw new Error("Quote not found");
  if (q.status === "ACCEPTED") throw new Error("Accepted quotes can't be edited");
  const data = await fields(fd, user.studioId);
  await db.$transaction([
    db.quoteItem.deleteMany({ where: { quoteId: id } }),
    db.quote.update({ where: { id }, data: { ...data, items: { create: items.map((it, i) => ({ ...it, sortOrder: i })) } } }),
  ]);
  revalidatePath(`/quotes/${id}`);
}

/** Emails the quote link to the client and marks it sent. */
export async function emailQuote(fd: FormData) {
  const user = await requireUser();
  const q = await db.quote.findFirst({ where: { id: req(fd, "id"), studioId: user.studioId }, include: { contact: true, items: true } });
  if (!q) throw new Error("Quote not found");
  const to = q.contact?.email;
  const result = !to
    ? { sent: false, error: "the client has no email address. Add one to the contact first." }
    : await sendTemplate({
        studioId: user.studioId,
        key: "quote_sent",
        to,
        userId: user.id,
        entity: { type: "quote", id: q.id },
        vars: {
          client_name: q.contact?.firstName,
          number: q.number,
          total: money(totals(fromRows(q.items), Number(q.taxRate), q.discount).total),
          link: `${appUrl()}/q/${q.publicToken}`,
        },
      });
  if (result.sent && q.status === "DRAFT") await db.quote.update({ where: { id: q.id }, data: { status: "SENT" } });
  revalidatePath(`/quotes/${q.id}`);
  redirect(`/quotes/${q.id}${emailFlash(result, to)}`);
}

export async function setQuoteStatus(fd: FormData) {
  const user = await requireUser();
  const id = req(fd, "id");
  const status = req(fd, "status") as QuoteStatus;
  if (!["DRAFT", "SENT", "DECLINED", "EXPIRED"].includes(status)) throw new Error("Unknown status");
  await db.quote.updateMany({ where: { id, studioId: user.studioId }, data: { status } });
  revalidatePath(`/quotes/${id}`);
}

export async function convertQuote(fd: FormData) {
  const user = await requireUser();
  const q = await db.quote.findFirst({ where: { id: req(fd, "id"), studioId: user.studioId }, include: { items: { orderBy: { sortOrder: "asc" } }, invoice: true } });
  if (!q) throw new Error("Quote not found");
  if (q.invoice) redirect(`/invoices/${q.invoice.id}`);
  const inv = await createInvoice(
    user.studioId,
    { contactId: q.contactId, projectId: q.projectId, quoteId: q.id, notes: q.notes, terms: q.terms, taxRate: Number(q.taxRate), discount: q.discount, dueDate: new Date(Date.now() + 14 * 864e5) },
    fromRows(q.items),
  );
  if (q.status !== "ACCEPTED") await db.quote.update({ where: { id: q.id }, data: { status: "ACCEPTED", acceptedAt: q.acceptedAt ?? new Date() } });
  await logActivity({ studioId: user.studioId, userId: user.id, entityType: "invoice", entityId: inv.id, action: "created", summary: `Converted quote ${q.number} to invoice ${inv.number}` });
  redirect(`/invoices/${inv.id}`);
}

export async function deleteQuote(fd: FormData) {
  const user = await requireUser();
  await db.quote.deleteMany({ where: { id: req(fd, "id"), studioId: user.studioId, invoice: null } });
  redirect("/quotes");
}
