import type Stripe from "stripe";
import { db } from "@/lib/db";
import { logActivity } from "@/lib/activity";
import { money } from "@/lib/format";
import { recalcPaid } from "@/lib/invoices";
import { stripe } from "@/lib/stripe";

/**
 * Stripe webhook. Subscribe to: checkout.session.completed, checkout.session.async_payment_succeeded, charge.refunded.
 * Idempotent: payments are keyed by checkout session id, so retries never double-count.
 */
export async function POST(req: Request) {
  const s = stripe();
  const secret = process.env.STRIPE_WEBHOOK_SECRET;
  if (!s || !secret) return new Response("Stripe not configured", { status: 501 });

  let event: Stripe.Event;
  try {
    event = s.webhooks.constructEvent(await req.text(), req.headers.get("stripe-signature") ?? "", secret);
  } catch {
    return new Response("Bad signature", { status: 400 });
  }

  if (event.type === "checkout.session.completed" || event.type === "checkout.session.async_payment_succeeded") {
    const session = event.data.object;
    const invoiceId = session.metadata?.invoiceId;
    if (invoiceId && session.payment_status === "paid" && session.amount_total) {
      const inv = await db.invoice.findUnique({ where: { id: invoiceId } });
      if (inv) {
        const pi = typeof session.payment_intent === "string" ? session.payment_intent : session.payment_intent?.id;
        await db.$transaction(async (tx) => {
          await tx.payment.upsert({
            where: { stripeCheckoutSessionId: session.id },
            create: {
              studioId: inv.studioId,
              invoiceId: inv.id,
              amount: session.amount_total!,
              method: "STRIPE",
              stripeCheckoutSessionId: session.id,
              stripePaymentIntentId: pi,
              reference: pi,
            },
            update: {},
          });
          await recalcPaid(tx, inv.id);
        });
        await logActivity({ studioId: inv.studioId, entityType: "invoice", entityId: inv.id, action: "paid", summary: `Stripe payment of ${money(session.amount_total)} on ${inv.number}` });
        const admins = await db.user.findMany({ where: { studioId: inv.studioId, active: true, role: { in: ["OWNER", "ADMIN"] } } });
        await db.notification.createMany({ data: admins.map((u) => ({ studioId: inv.studioId, userId: u.id, title: `Paid: ${money(session.amount_total)} on ${inv.number}`, href: `/invoices/${inv.id}` })) });
      }
    }
  }

  if (event.type === "charge.refunded") {
    const charge = event.data.object;
    const pi = typeof charge.payment_intent === "string" ? charge.payment_intent : charge.payment_intent?.id;
    const payment = pi ? await db.payment.findUnique({ where: { stripePaymentIntentId: pi } }) : null;
    if (payment) {
      await db.$transaction(async (tx) => {
        await tx.payment.update({ where: { id: payment.id }, data: { refundedAmount: charge.amount_refunded } });
        await recalcPaid(tx, payment.invoiceId);
      });
    }
  }

  return Response.json({ received: true });
}
