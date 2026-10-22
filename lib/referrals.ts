import { db } from "./db";
import { money } from "./format";
import { newCode } from "./packages";
import { appUrl } from "./stripe";
import { sendTemplate } from "./email";
import { logActivity } from "./activity";

/** The client's personal referral link (/r/<code>), making the code the first time. */
export async function referralUrl(contactId: string) {
  const c = await db.contact.findUniqueOrThrow({ where: { id: contactId }, include: { studio: { select: { name: true } } } });
  let code = c.referralCode;
  for (let i = 0; !code && i < 5; i++) {
    const next = newCode(c.studio.name);
    if (!(await db.contact.findUnique({ where: { referralCode: next } }))) {
      await db.contact.update({ where: { id: c.id }, data: { referralCode: next } });
      code = next;
    }
  }
  return `${appUrl()}/r/${code}`;
}

/** Records who referred a contact (only if nobody has been recorded yet, and never themselves). */
export async function setReferrer(contactId: string, code: string | null | undefined) {
  if (!code) return;
  const referrer = await db.contact.findUnique({ where: { referralCode: code.toUpperCase() } });
  if (!referrer || referrer.id === contactId) return;
  await db.contact.updateMany({ where: { id: contactId, referredById: null, studioId: referrer.studioId }, data: { referredById: referrer.id } });
}

/**
 * After a payment: if this client was referred and has now paid in full on an invoice, give the
 * referrer a gift card for the studio's referral reward and email it to them. Once per client.
 */
export async function rewardReferral(invoiceId: string) {
  try {
    const inv = await db.invoice.findUnique({ where: { id: invoiceId }, include: { studio: true, contact: { include: { referredBy: true } } } });
    const c = inv?.contact;
    if (!inv || !c?.referredBy || c.referralRewardAt || inv.status !== "PAID" || inv.studio.referralReward <= 0) return;
    // Claim the reward first so two payments landing together can't both give one.
    const claimed = await db.contact.updateMany({ where: { id: c.id, referralRewardAt: null }, data: { referralRewardAt: new Date() } });
    if (!claimed.count) return;
    const amount = inv.studio.referralReward;
    const card = await db.credit.create({
      data: { studioId: inv.studioId, kind: "GIFT", code: newCode(inv.studio.name), title: `Referral thank-you: ${c.firstName}`, total: amount, price: 0, contactId: c.referredBy.id, notes: `For referring ${c.firstName} ${c.lastName ?? ""}`.trim() },
    });
    await logActivity({ studioId: inv.studioId, entityType: "credit", entityId: card.id, action: "created", summary: `Referral reward ${money(amount)} for ${c.referredBy.firstName} (referred ${c.firstName})` });
    await sendTemplate({
      studioId: inv.studioId,
      key: "referral_reward",
      to: c.referredBy.email,
      entity: { type: "contact", id: c.referredBy.id },
      vars: { client_name: c.referredBy.firstName, friend: c.firstName, amount: money(amount), code: card.code, gift_link: `${appUrl()}/gift/${card.code}`, referral_link: await referralUrl(c.referredBy.id) },
    });
  } catch (e) {
    console.error("rewardReferral failed", e);
  }
}

/** When an online request gets its contact: carry over the tracked link, referral and source. */
export async function creditRequest(contactId: string, booking: { linkId: string | null; referralCode: string | null }) {
  if (booking.linkId) {
    const link = await db.trackedLink.findUnique({ where: { id: booking.linkId } });
    await db.contact.updateMany({ where: { id: contactId, firstLinkId: null }, data: { firstLinkId: booking.linkId } });
    if (link) await db.contact.updateMany({ where: { id: contactId, source: null }, data: { source: `${link.platform ?? "Link"}: ${link.label}` } });
  }
  if (booking.referralCode) {
    await setReferrer(contactId, booking.referralCode);
    const c = await db.contact.findUnique({ where: { id: contactId }, include: { referredBy: true } });
    if (c?.referredBy) await db.contact.updateMany({ where: { id: contactId, source: null }, data: { source: `Referral: ${c.referredBy.firstName} ${c.referredBy.lastName ?? ""}`.trim() } });
  }
}
