import { db } from "./db";
import { sendTemplate, type SendResult } from "./email";
import { fmtDate, money } from "./format";
import { dueNow } from "./invoices";
import { clientPageUrl } from "./clientPage";
import { appUrl } from "./stripe";

/** Emails an invoice (or booking deposit request) to its client and marks it sent. Never throws. */
export async function sendInvoiceEmail(invoiceId: string, userId?: string | null): Promise<SendResult & { to?: string | null }> {
  const inv = await db.invoice.findUnique({ where: { id: invoiceId }, include: { contact: true, depositBooking: true } });
  if (!inv) return { sent: false, error: "Invoice not found" };
  const to = inv.contact?.email;
  if (!to) return { sent: false, error: "the client has no email address. Add one to the contact first.", to };
  const now = dueNow(inv);
  const result = await sendTemplate({
    studioId: inv.studioId,
    key: inv.depositBooking ? "deposit_requested" : now.deposit ? "invoice_deposit" : "invoice_sent",
    to,
    userId,
    entity: { type: "invoice", id: inv.id },
    vars: {
      client_name: inv.contact?.firstName,
      number: inv.number,
      amount: money(now.amount),
      total: money(inv.total),
      due_date: fmtDate(inv.dueDate),
      date: inv.depositBooking ? fmtDate(inv.depositBooking.startsAt) : "",
      link: `${appUrl()}/i/${inv.publicToken}`,
      client_page: await clientPageUrl(inv.contactId),
    },
  });
  if (result.sent) await db.invoice.update({ where: { id: inv.id }, data: { sentAt: inv.sentAt ?? new Date(), status: inv.status === "DRAFT" ? "SENT" : inv.status } });
  return { ...result, to };
}
