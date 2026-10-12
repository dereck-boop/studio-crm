import { addDays } from "date-fns";
import { db } from "@/lib/db";
import { emailBooking } from "@/lib/bookingEmails";
import { sendEmail } from "@/lib/email";
import { fmtDate, fmtTime, inTz } from "@/lib/format";
import { appUrl } from "@/lib/stripe";

/**
 * Daily job (Vercel Cron, see vercel.json): emails clients a reminder for tomorrow's confirmed
 * sessions and emails each team member their to-do reminders that are due. Safe to run more than
 * once a day: reminderSentAt stops repeats.
 */
export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret || req.headers.get("authorization") !== `Bearer ${secret}`) return new Response("Unauthorized", { status: 401 });

  // "Tomorrow" in the studio's timezone.
  const today = inTz(new Date());
  today.setHours(0, 0, 0, 0);
  const tomorrow = addDays(today, 1);
  const dayAfter = addDays(today, 2);

  const bookings = await db.booking.findMany({
    where: { status: "CONFIRMED", reminderSentAt: null, startsAt: { gte: tomorrow, lt: dayAfter } },
    select: { id: true },
  });
  let reminders = 0;
  for (const b of bookings) {
    const r = await emailBooking(b.id, "booking_reminder");
    // Mark it even when there is no client email, so it isn't retried every run.
    await db.booking.update({ where: { id: b.id }, data: { reminderSentAt: new Date() } });
    if (r.sent) reminders++;
  }

  // To-do reminders: one email per person listing everything whose reminder time has arrived.
  const tasks = await db.task.findMany({
    where: { status: { not: "DONE" }, reminderSentAt: null, remindAt: { lt: tomorrow }, OR: [{ assigneeId: { not: null } }, { createdById: { not: null } }] },
    include: { assignee: true, createdBy: true, project: true },
    orderBy: { remindAt: "asc" },
  });
  const byUser = new Map<string, typeof tasks>();
  // Goes to whoever it's assigned to, else whoever created it.
  for (const t of tasks) {
    const to = (t.assigneeId ?? t.createdById)!;
    byUser.set(to, [...(byUser.get(to) ?? []), t]);
  }
  let digests = 0;
  for (const list of byUser.values()) {
    const user = (list[0]!.assignee ?? list[0]!.createdBy)!;
    if (!user.active) continue;
    const lines = list.map((t) => `• ${t.title}${t.project ? ` (${t.project.name})` : ""}${t.dueDate ? `, due ${fmtDate(t.dueDate)}` : ""}${t.remindAt ? ` [${fmtTime(t.remindAt)}]` : ""}`);
    const r = await sendEmail({
      to: user.email,
      subject: `Your to-dos: ${list.length} reminder${list.length > 1 ? "s" : ""}`,
      text: `Hi ${user.name.split(" ")[0]},\n\n${lines.join("\n")}\n\n${appUrl()}/tasks`,
    });
    if (r.sent) {
      await db.task.updateMany({ where: { id: { in: list.map((t) => t.id) } }, data: { reminderSentAt: new Date() } });
      digests++;
    }
  }

  return Response.json({ bookingReminders: reminders, bookingsChecked: bookings.length, todoDigests: digests });
}
