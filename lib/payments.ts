import type Stripe from "stripe";
import { db } from "./db";
import { logActivity } from "./activity";
import { fullName, money } from "./format";
import { balance, recalcPaid } from "./invoices";
import { notifyStudio, sendTemplate } from "./email";
import { emailBooking } from "./bookingEmails";
import { appUrl } from "./stripe";
import { clientPageUrl } from "./clientPage";
import { fillStripeFees } from "./stripeFees";
import { onBookingConfirmed } from "./bookingConfirmed";
import { afterPayment } from "./afterPayment";

/**
 * Records a paid Stripe Checkout session against its invoice. Called from the webhook and from the
 * client's return to the invoice page, so it is idempotent: payments are keyed by checkout session id.
 * Returns true when this call recorded the payment.
 */
export async function recordCheckoutPayment(session: Stripe.Checkout.Session): Promise<boolean> {
  const invoiceId = session.metadata?.invoiceId;
  if (!invoiceId || session.payment_status !== "paid" || !session.amount_total) return false;
  const inv = await db.invoice.findUnique({ where: { id: invoiceId }, include: { contact: true } });
  if (!inv) return false;
  if (await db.payment.findUnique({ where: { stripeCheckoutSessionId: session.id } })) return false;

  const pi = typeof session.payment_intent === "string" ? session.payment_intent : session.payment_intent?.id;
  let result: Awaited<ReturnType<typeof recalcPaid>>;
  try {
    result = await db.$transaction(async (tx) => {
      await tx.payment.create({
        data: {
          studioId: inv.studioId,
          invoiceId: inv.id,
          amount: session.amount_total!,
          method: "STRIPE",
          stripeCheckoutSessionId: session.id,
          stripePaymentIntentId: pi,
          reference: pi,
        },
      });
      return recalcPaid(tx, inv.id);
    });
  } catch (e) {
    // The webhook and the return page can race; the unique session id means the other one won.
    if ((e as { code?: string }).code === "P2002") return false;
    throw e;
  }
  await logActivity({ studioId: inv.studioId, entityType: "invoice", entityId: inv.id, action: "paid", summary: `Stripe payment of ${money(session.amount_total)} on ${inv.number}` });
  await afterPayment(inv.id);
  // Stripe's fee becomes an expense automatically; the daily job retries any not ready yet.
  await fillStripeFees(inv.studioId, 3);
  const admins = await db.user.findMany({ where: { studioId: inv.studioId, active: true, role: { in: ["OWNER", "ADMIN"] } } });
  await db.notification.createMany({ data: admins.map((u) => ({ studioId: inv.studioId, userId: u.id, title: `Paid: ${money(session.amount_total!)} on ${inv.number}`, href: `/invoices/${inv.id}` })) });

  const amount = money(session.amount_total);
  await sendTemplate({
    studioId: inv.studioId,
    key: "payment_receipt",
    to: inv.contact?.email ?? session.customer_details?.email,
    entity: { type: "invoice", id: inv.id },
    vars: {
      client_name: inv.contact?.firstName ?? session.customer_details?.name?.split(" ")[0],
      number: inv.number,
      amount,
      balance: money(balance(result)),
      link: `${appUrl()}/i/${inv.publicToken}`,
      client_page: await clientPageUrl(inv.contactId),
    },
  });
  await notifyStudio(inv.studioId, `Paid: ${amount} on ${inv.number}`, `${inv.contact ? fullName(inv.contact) : "A client"} paid ${amount} by card on invoice ${inv.number}.\n\n${appUrl()}/invoices/${inv.id}`);
  if (result.confirmedBookingId) {
    await emailBooking(result.confirmedBookingId, "booking_confirmed");
    await onBookingConfirmed(result.confirmedBookingId);
  }
  return true;
}
