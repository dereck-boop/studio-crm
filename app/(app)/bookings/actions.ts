"use server";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import type { BookingStatus } from "@prisma/client";
import { db } from "@/lib/db";
import { requireUser } from "@/lib/auth";
import { logActivity } from "@/lib/activity";
import { expandRepeat, findConflicts, rruleFor } from "@/lib/bookings";
import { toCents } from "@/lib/format";
import { date, int, req, str } from "@/lib/form";
import { BOOKING_STATUSES } from "@/lib/status";
import { resolveClient } from "@/lib/contacts";

export type BookingResult = { error?: string; conflicts?: string[] } | null;

function fields(fd: FormData) {
  const startsAt = date(fd, "startsAt");
  const endsAt = date(fd, "endsAt");
  if (!startsAt || !endsAt) throw new Error("Start and end are required");
  if (endsAt <= startsAt) throw new Error("End must be after start");
  const status = (str(fd, "status") ?? "HOLD") as BookingStatus;
  return {
    title: req(fd, "title", "Title"),
    roomId: req(fd, "roomId", "Room"),
    typeId: str(fd, "typeId"),
    contactId: str(fd, "contactId"),
    projectId: str(fd, "projectId"),
    engineerId: str(fd, "engineerId"),
    status: BOOKING_STATUSES.includes(status) ? status : "HOLD",
    rate: toCents(fd.get("rate")),
    depositAmount: toCents(fd.get("depositAmount")),
    notes: str(fd, "notes"),
    startsAt,
    endsAt,
  };
}

export async function createBooking(_: BookingResult, fd: FormData): Promise<BookingResult> {
  const user = await requireUser();
  let data;
  try { data = fields(fd); } catch (e) { return { error: (e as Error).message }; }
  const repeat = str(fd, "repeat") as "DAILY" | "WEEKLY" | "BIWEEKLY" | "MONTHLY" | null;
  const count = Math.min(Math.max(int(fd, "repeatCount") ?? 1, 1), 52);
  const duration = data.endsAt.getTime() - data.startsAt.getTime();
  const starts = repeat ? expandRepeat(data.startsAt, repeat, count) : [data.startsAt];

  if (fd.get("override") !== "on") {
    const conflicts = (
      await Promise.all(starts.map((s) => findConflicts({ studioId: user.studioId, roomId: data.roomId, engineerId: data.engineerId, startsAt: s, endsAt: new Date(s.getTime() + duration) })))
    ).flat();
    if (conflicts.length) return { conflicts };
  }
  // Create an inline "New client" only once the booking is going ahead.
  try { data.contactId = await resolveClient(fd, user.studioId, "contactId"); } catch (e) { return { error: (e as Error).message }; }

  const series = repeat ? await db.bookingSeries.create({ data: { studioId: user.studioId, rrule: rruleFor(repeat, count) } }) : null;
  const created = await db.$transaction(
    starts.map((s) =>
      db.booking.create({
        data: { ...data, studioId: user.studioId, seriesId: series?.id, startsAt: s, endsAt: new Date(s.getTime() + duration) },
      }),
    ),
  );
  await logActivity({ studioId: user.studioId, userId: user.id, entityType: "booking", entityId: created[0]!.id, action: "created", summary: `Booked “${data.title}”${created.length > 1 ? ` (${created.length} sessions)` : ""}` });
  redirect(`/bookings/${created[0]!.id}`);
}

export async function updateBooking(_: BookingResult, fd: FormData): Promise<BookingResult> {
  const user = await requireUser();
  const id = req(fd, "id");
  let data;
  try { data = fields(fd); } catch (e) { return { error: (e as Error).message }; }
  if (fd.get("override") !== "on") {
    const conflicts = await findConflicts({ studioId: user.studioId, roomId: data.roomId, engineerId: data.engineerId, startsAt: data.startsAt, endsAt: data.endsAt, excludeId: id });
    if (conflicts.length) return { conflicts };
  }
  try { data.contactId = await resolveClient(fd, user.studioId, "contactId"); } catch (e) { return { error: (e as Error).message }; }
  await db.booking.updateMany({ where: { id, studioId: user.studioId }, data });
  revalidatePath(`/bookings/${id}`);
  return null;
}

export async function setBookingStatus(fd: FormData) {
  const user = await requireUser();
  const id = req(fd, "id");
  const status = req(fd, "status") as BookingStatus;
  if (!BOOKING_STATUSES.includes(status)) throw new Error("Unknown status");
  await db.booking.updateMany({ where: { id, studioId: user.studioId }, data: { status } });
  await logActivity({ studioId: user.studioId, userId: user.id, entityType: "booking", entityId: id, action: "status_changed", summary: `Booking ${status.toLowerCase()}` });
  revalidatePath(`/bookings/${id}`);
  revalidatePath("/bookings");
}

export async function markDepositPaid(fd: FormData) {
  const user = await requireUser();
  const id = req(fd, "id");
  await db.booking.updateMany({ where: { id, studioId: user.studioId }, data: { depositPaidAt: new Date(), status: "CONFIRMED" } });
  revalidatePath(`/bookings/${id}`);
}

export async function deleteBooking(fd: FormData) {
  const user = await requireUser();
  const id = req(fd, "id");
  const scope = str(fd, "scope");
  const b = await db.booking.findFirst({ where: { id, studioId: user.studioId } });
  if (!b) redirect("/bookings");
  if (scope === "future" && b.seriesId) {
    await db.booking.deleteMany({ where: { seriesId: b.seriesId, startsAt: { gte: b.startsAt } } });
  } else {
    await db.booking.delete({ where: { id } });
  }
  redirect("/bookings");
}
