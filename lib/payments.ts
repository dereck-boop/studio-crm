import type Stripe from "stripe";
import { db } from "./db";
import { logActivity } from "./activity";
import { money } from "./format";
import { recalcPaid } from "./invoices";

/**
 * Records a paid Stripe Checkout session against its invoice. Called from the webhook and from the
 * client's return to the invoice page, so it is idempotent: payments are keyed by checkout session id.
 * Returns true when this call recorded the payment.
 */
export async function recordCheckoutPayment(session: Stripe.Checkout.Session): Promise<boolean> {
  const invoiceId = session.metadata?.invoiceId;
  if (!invoiceId || session.payment_status !== "paid" || !session.amount_total) return false;
  const inv = await db.invoice.findUnique({ where: { id: invoiceId } });
  if (!inv) return false;
  if (await db.payment.findUnique({ where: { stripeCheckoutSessionId: session.id } })) return false;

  const pi = typeof session.payment_intent === "string" ? session.payment_intent : session.payment_intent?.id;
  try {
    await db.$transaction(async (tx) => {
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
      await recalcPaid(tx, inv.id);
    });
  } catch (e) {
    // The webhook and the return page can race; the unique session id means the other one won.
    if ((e as { code?: string }).code === "P2002") return false;
    throw e;
  }
  await logActivity({ studioId: inv.studioId, entityType: "invoice", entityId: inv.id, action: "paid", summary: `Stripe payment of ${money(session.amount_total)} on ${inv.number}` });
  const admins = await db.user.findMany({ where: { studioId: inv.studioId, active: true, role: { in: ["OWNER", "ADMIN"] } } });
  await db.notification.createMany({ data: admins.map((u) => ({ studioId: inv.studioId, userId: u.id, title: `Paid: ${money(session.amount_total!)} on ${inv.number}`, href: `/invoices/${inv.id}` })) });
  return true;
}
