"use server";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { db } from "@/lib/db";
import { logActivity } from "@/lib/activity";
import { fullName } from "@/lib/format";
import { req } from "@/lib/form";
import { dueNow } from "@/lib/invoices";
import { appUrl, stripe } from "@/lib/stripe";

export async function respondToQuote(fd: FormData) {
  const token = req(fd, "token");
  const accept = fd.get("decision") === "accept";
  const q = await db.quote.findUnique({ where: { publicToken: token } });
  if (!q || !["SENT", "DRAFT"].includes(q.status)) return;
  if (q.validUntil && q.validUntil < new Date() && accept) throw new Error("This quote has expired. Please contact the studio.");
  await db.quote.update({ where: { id: q.id }, data: accept ? { status: "ACCEPTED", acceptedAt: new Date() } : { status: "DECLINED" } });
  await logActivity({ studioId: q.studioId, entityType: "quote", entityId: q.id, action: accept ? "accepted" : "declined", summary: `Client ${accept ? "accepted" : "declined"} quote ${q.number}` });
  const admins = await db.user.findMany({ where: { studioId: q.studioId, active: true, role: { in: ["OWNER", "ADMIN"] } } });
  await db.notification.createMany({ data: admins.map((u) => ({ studioId: q.studioId, userId: u.id, title: `Quote ${q.number} ${accept ? "accepted" : "declined"}`, href: `/quotes/${q.id}` })) });
  revalidatePath(`/q/${token}`);
}

/** Start a Stripe Checkout session for what's due now: the deposit if one is asked for and unpaid, else the remaining balance. */
export async function payInvoice(fd: FormData) {
  const s = stripe();
  if (!s) throw new Error("Online payments aren't set up yet");
  const token = req(fd, "token");
  const inv = await db.invoice.findUnique({ where: { publicToken: token }, include: { contact: true, studio: true } });
  if (!inv || !["SENT", "PARTIAL", "DRAFT"].includes(inv.status)) redirect(`/i/${token}`);
  const { amount, deposit } = dueNow(inv);
  if (amount < 50) redirect(`/i/${token}`); // Stripe minimum is $0.50
  const session = await s.checkout.sessions.create({
    mode: "payment",
    line_items: [{
      quantity: 1,
      price_data: {
        currency: inv.studio.currency.toLowerCase(),
        unit_amount: amount,
        product_data: { name: `${inv.studio.name} · Invoice ${inv.number}${inv.isDeposit || deposit ? " (deposit)" : ""}` },
      },
    }],
    customer_email: inv.contact?.email ?? undefined,
    client_reference_id: inv.id,
    metadata: { invoiceId: inv.id, studioId: inv.studioId },
    payment_intent_data: { metadata: { invoiceId: inv.id, studioId: inv.studioId }, description: `Invoice ${inv.number}${inv.contact ? ` · ${fullName(inv.contact)}` : ""}` },
    success_url: `${appUrl()}/i/${token}?session_id={CHECKOUT_SESSION_ID}`,
    cancel_url: `${appUrl()}/i/${token}`,
  });
  redirect(session.url!);
}
