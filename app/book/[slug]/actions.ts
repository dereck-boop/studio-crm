"use server";
import { db } from "@/lib/db";
import { closedOn } from "@/lib/events";
import { logActivity } from "@/lib/activity";
import { req, str } from "@/lib/form";
import { emailBooking } from "@/lib/bookingEmails";
import { notifyStudio } from "@/lib/email";
import { fmtDate, format, parseLocal } from "@/lib/format";
import { appUrl } from "@/lib/stripe";
import { REQUEST_SERVICES, socialUrl } from "@/lib/requestServices";

const startOfToday = () => parseLocal(format(new Date(), "yyyy-MM-dd"))!;

export type RequestResult = { ok?: boolean; error?: string } | null;

export async function requestBooking(_: RequestResult, fd: FormData): Promise<RequestResult> {
  if (str(fd, "website")) return { ok: true }; // honeypot: bots fill hidden fields
  try {
    const studio = await db.studio.findUnique({ where: { slug: req(fd, "slug") } });
    if (!studio) return { error: "Studio not found." };
    const room = await db.room.findFirst({ where: { id: req(fd, "roomId", "Room"), studioId: studio.id, active: true, onlineBooking: true } });
    if (!room) return { error: "Please choose a studio." };
    const service = req(fd, "service", "Service requested");
    if (!(REQUEST_SERVICES as readonly string[]).includes(service)) return { error: "Please choose a service." };
    // Clients pick a day; the studio sets the hours. Hold a placeholder slot until then.
    const day = str(fd, "date");
    const startsAt = day ? parseLocal(`${day}T10:00`) : null;
    if (!startsAt || startsAt < startOfToday()) return { error: "Please choose a day from today on." };
    if (await closedOn(studio.id, startsAt)) return { error: `Sorry, the studio is closed on ${fmtDate(startsAt)}. Please choose another day.` };
    const endsAt = new Date(startsAt.getTime() + 240 * 60_000);
    const firstName = req(fd, "firstName", "First name");
    const lastName = req(fd, "lastName", "Last name");
    const name = `${firstName} ${lastName}`;
    const email = req(fd, "email", "Email").toLowerCase();
    const artist = req(fd, "artist", "Artist, band or project name");
    const social = socialUrl(req(fd, "social", "Instagram / social media link"));
    const contact = await db.contact.findFirst({ where: { studioId: studio.id, email } });

    const booking = await db.booking.create({
      data: {
        studioId: studio.id,
        roomId: room.id,
        status: "REQUESTED",
        title: `${service} – ${artist}`,
        startsAt,
        endsAt,
        contactId: contact?.id,
        requestName: name,
        requestFirstName: firstName,
        requestLastName: lastName,
        requestEmail: email,
        requestPhone: str(fd, "phone"),
        requestArtist: artist,
        requestSocial: social,
        requestService: service,
        requestNotes: req(fd, "notes", "Message"),
        timeTbd: true,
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
      `Booking request: ${name}, ${fmtDate(startsAt)}`,
      `${name} (${email}${booking.requestPhone ? `, ${booking.requestPhone}` : ""}) requested ${service} for ${artist} in ${room.name} on ${fmtDate(startsAt)}.\n${social}\n\nSet the hours on the booking before confirming.${booking.requestNotes ? `\n\n${booking.requestNotes}` : ""}\n\n${appUrl()}/bookings/${booking.id}`,
    );
    return { ok: true };
  } catch (e) {
    return { error: (e as Error).message };
  }
}
