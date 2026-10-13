"use server";
import { db } from "@/lib/db";
import { findConflicts } from "@/lib/bookings";
import { logActivity } from "@/lib/activity";
import { date, int, req, str } from "@/lib/form";
import { emailBooking } from "@/lib/bookingEmails";
import { notifyStudio } from "@/lib/email";
import { fmtDateTime } from "@/lib/format";
import { appUrl } from "@/lib/stripe";

export type RequestResult = { ok?: boolean; error?: string } | null;

export async function requestBooking(_: RequestResult, fd: FormData): Promise<RequestResult> {
  if (str(fd, "website")) return { ok: true }; // honeypot: bots fill hidden fields
  try {
    const studio = await db.studio.findUnique({ where: { slug: req(fd, "slug") } });
    if (!studio) return { error: "Studio not found." };
    const room = await db.room.findFirst({ where: { id: req(fd, "roomId", "Room"), studioId: studio.id, active: true, onlineBooking: true } });
    if (!room) return { error: "Please choose a studio." };
    const service = str(fd, "serviceId")
      ? await db.service.findFirst({ where: { id: str(fd, "serviceId")!, studioId: studio.id, bookable: true, active: true } })
      : null;
    const startsAt = date(fd, "startsAt");
    if (!startsAt || startsAt < new Date()) return { error: "Please choose a future start time." };
    const hours = Math.min(Math.max(int(fd, "hours") ?? (service?.durationMin ? service.durationMin / 60 : 4), 1), 16);
    const endsAt = new Date(startsAt.getTime() + hours * 36e5);
    if ((await findConflicts({ studioId: studio.id, roomId: room.id, startsAt, endsAt })).length) {
      return { error: `${room.name} is already booked at that time. Please pick another time or studio.` };
    }
    const name = req(fd, "name", "Your name");
    const email = req(fd, "email", "Email").toLowerCase();
    const rate = service ? service.unitPrice * (service.unit === "hour" ? hours : 1) : room.hourlyRate ? room.hourlyRate * hours : null;
    const pct = service?.depositPercent ?? studio.depositPercent;
    const contact = await db.contact.findFirst({ where: { studioId: studio.id, email } });

    const booking = await db.booking.create({
      data: {
        studioId: studio.id,
        roomId: room.id,
        serviceId: service?.id,
        status: "REQUESTED",
        title: `${service?.name ?? "Session"} – ${name}`,
        startsAt,
        endsAt,
        contactId: contact?.id,
        requestName: name,
        requestEmail: email,
        requestPhone: str(fd, "phone"),
        requestNotes: str(fd, "notes"),
        rate,
        depositAmount: rate && pct ? Math.round((rate * pct) / 100) : null,
      },
    });
    const admins = await db.user.findMany({ where: { studioId: studio.id, active: true, role: { in: ["OWNER", "ADMIN"] } } });
    await db.notification.createMany({
      data: admins.map((u) => ({ studioId: studio.id, userId: u.id, title: `Booking request from ${name}`, href: `/bookings/${booking.id}` })),
    });
    await logActivity({ studioId: studio.id, entityType: "booking", entityId: booking.id, action: "requested", summary: `Online booking request from ${name}` });
    await emailBooking(booking.id, "booking_requested");
    await notifyStudio(
      studio.id,
      `Booking request: ${name}, ${fmtDateTime(startsAt)}`,
      `${name} (${email}${booking.requestPhone ? `, ${booking.requestPhone}` : ""}) requested ${room.name} on ${fmtDateTime(startsAt)} for ${hours} hours.${booking.requestNotes ? `\n\n${booking.requestNotes}` : ""}\n\n${appUrl()}/bookings/${booking.id}`,
    );
    return { ok: true };
  } catch (e) {
    return { error: (e as Error).message };
  }
}
