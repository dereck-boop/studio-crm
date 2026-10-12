import type Stripe from "stripe";
import { db } from "@/lib/db";
import { recalcPaid } from "@/lib/invoices";
import { recordCheckoutPayment } from "@/lib/payments";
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
    await recordCheckoutPayment(event.data.object);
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
