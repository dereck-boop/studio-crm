import { db } from "./db";
import { agreementCovered, sendAgreement } from "./agreement";
import { sendIntake } from "./intake";
import { syncSoon } from "./google";

/**
 * Paperwork that goes out when a session is confirmed (by hand, from a request, or by its deposit
 * being paid): the recording agreement and the pre-session questionnaire, each if turned on in
 * Studio Settings. Never throws, and safe to call more than once.
 */
export async function onBookingConfirmed(bookingId: string, userId?: string | null) {
  try {
    syncSoon(bookingId);
    const b = await db.booking.findUnique({ where: { id: bookingId }, include: { studio: true, contact: true } });
    if (!b || b.status !== "CONFIRMED" || b.endsAt < new Date()) return;
    if (b.studio.agreementOnConfirm && b.contact?.email && !(await agreementCovered(b.contact.id))) {
      await sendAgreement(b.studioId, { contactId: b.contact.id, bookingId: b.id, projectId: b.projectId, userId });
    }
    if (b.studio.intakeOnConfirm && !b.intakeSentAt && (b.contact?.email ?? b.requestEmail)) await sendIntake(b.id, userId);
  } catch (e) {
    console.error("onBookingConfirmed failed", e);
  }
}
