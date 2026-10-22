import "server-only";
import { after } from "next/server";
import { db } from "./db";
import { appUrl } from "./stripe";
import { fmtDateTime, fmtTime, format, parseLocal, TZ } from "./format";
import { nextDay } from "./events";
import { seal, unseal } from "./secrets";
import { INACTIVE_BOOKING } from "./status";

/**
 * Two-way Google Calendar sync for the studio owner's calendar:
 * - out: confirmed sessions and holds are added to (and kept up to date on) the Google calendar;
 * - in: busy times already on that calendar warn about clashes when booking, and show on Bookings.
 * Needs GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET (see README). Every call fails quietly: a Google
 * outage must never stop a booking from saving.
 */

const AUTH = "https://accounts.google.com/o/oauth2/v2/auth";
const TOKEN = "https://oauth2.googleapis.com/token";
const API = "https://www.googleapis.com/calendar/v3";
export const GOOGLE_SCOPES = "openid email https://www.googleapis.com/auth/calendar.events";

export const googleConfigured = () => Boolean(process.env.GOOGLE_CLIENT_ID && process.env.GOOGLE_CLIENT_SECRET);
export const redirectUri = () => `${appUrl()}/api/google/callback`;

export function authUrl(state: string) {
  const q = new URLSearchParams({ client_id: process.env.GOOGLE_CLIENT_ID!, redirect_uri: redirectUri(), response_type: "code", scope: GOOGLE_SCOPES, access_type: "offline", prompt: "consent", include_granted_scopes: "true", state });
  return `${AUTH}?${q}`;
}

/** Swaps the code from Google's sign-in screen for a long-lived refresh token and the account's email. */
export async function exchangeCode(code: string) {
  const res = await fetch(TOKEN, {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ code, client_id: process.env.GOOGLE_CLIENT_ID!, client_secret: process.env.GOOGLE_CLIENT_SECRET!, redirect_uri: redirectUri(), grant_type: "authorization_code" }),
  });
  const j = (await res.json()) as { refresh_token?: string; id_token?: string; error_description?: string; error?: string };
  if (!res.ok || !j.refresh_token) throw new Error(j.error_description ?? j.error ?? "Google didn't send a refresh token");
  // The id_token came straight from Google over TLS, so its payload can be read without checking the signature.
  const email = j.id_token ? (JSON.parse(Buffer.from(j.id_token.split(".")[1]!, "base64url").toString()) as { email?: string }).email ?? null : null;
  return { refreshToken: seal("google", j.refresh_token), email };
}

const tokens = new Map<string, { token: string; expires: number }>();

async function accessToken(studioId: string, sealed: string) {
  const hit = tokens.get(studioId);
  if (hit && hit.expires > Date.now() + 60_000) return hit.token;
  const res = await fetch(TOKEN, {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ refresh_token: unseal("google", sealed), client_id: process.env.GOOGLE_CLIENT_ID!, client_secret: process.env.GOOGLE_CLIENT_SECRET!, grant_type: "refresh_token" }),
    signal: AbortSignal.timeout(8000),
  });
  const j = (await res.json()) as { access_token?: string; expires_in?: number; error?: string };
  if (j.error === "invalid_grant") {
    // Access was removed in Google (or expired): show "Connect again" in Settings.
    await db.studio.update({ where: { id: studioId }, data: { googleRefreshToken: null } });
    throw new Error("Google Calendar access was removed. Connect it again in Settings.");
  }
  if (!res.ok || !j.access_token) throw new Error(`Google sign-in failed (${j.error ?? res.status})`);
  tokens.set(studioId, { token: j.access_token, expires: Date.now() + (j.expires_in ?? 3600) * 1000 });
  return j.access_token;
}

async function connection(studioId: string) {
  if (!googleConfigured()) return null;
  const s = await db.studio.findUnique({ where: { id: studioId }, select: { googleRefreshToken: true, googleCalendarId: true } });
  if (!s?.googleRefreshToken) return null;
  const calendar = encodeURIComponent(s.googleCalendarId || "primary");
  const token = await accessToken(studioId, s.googleRefreshToken);
  const call = (path: string, init: RequestInit = {}) =>
    fetch(`${API}/calendars/${calendar}${path}`, { ...init, headers: { authorization: `Bearer ${token}`, "content-type": "application/json", ...init.headers }, signal: AbortSignal.timeout(8000) });
  return { call };
}

type Synced = { id: string; studioId: string; title: string; status: string; startsAt: Date; endsAt: Date; timeTbd: boolean; notes: string | null; googleEventId: string | null; room: { name: string; address: string | null }; contact: { firstName: string; lastName: string | null } | null; engineer: { name: string } | null };

const SYNCED_STATUSES = ["HOLD", "CONFIRMED", "COMPLETED"];
const dateOnly = (d: Date) => format(d, "yyyy-MM-dd");

function eventBody(b: Synced) {
  const who = b.contact ? [b.contact.firstName, b.contact.lastName].filter(Boolean).join(" ") : null;
  const time = b.timeTbd
    ? { start: { date: dateOnly(b.startsAt) }, end: { date: nextDay(dateOnly(b.startsAt)) } }
    : { start: { dateTime: b.startsAt.toISOString(), timeZone: TZ }, end: { dateTime: b.endsAt.toISOString(), timeZone: TZ } };
  return {
    summary: `${b.status === "HOLD" ? "HOLD: " : ""}${b.title}${b.room.name ? ` · ${b.room.name}` : ""}`,
    location: b.room.address ?? undefined,
    description: [who && `Client: ${who}`, b.engineer && `Engineer: ${b.engineer.name}`, b.timeTbd && "Hours not set yet", b.notes, `${appUrl()}/bookings/${b.id}`].filter(Boolean).join("\n"),
    ...time,
    transparency: "opaque",
    extendedProperties: { private: { crmBookingId: b.id } },
  };
}

/** Adds, updates or removes one booking's event on the Google calendar. Returns false if not connected. */
export async function syncBooking(bookingId: string) {
  const b = await db.booking.findUnique({ where: { id: bookingId }, include: { room: true, contact: true, engineer: true } });
  if (!b) return false;
  const g = await connection(b.studioId);
  if (!g) return false;
  const wanted = SYNCED_STATUSES.includes(b.status);
  if (!wanted) {
    if (b.googleEventId) {
      const res = await g.call(`/events/${encodeURIComponent(b.googleEventId)}`, { method: "DELETE" });
      if (!res.ok && res.status !== 404 && res.status !== 410) throw new Error(`Google: ${res.status}`);
      await db.booking.update({ where: { id: b.id }, data: { googleEventId: null } });
    }
    return true;
  }
  const body = JSON.stringify(eventBody(b));
  if (b.googleEventId) {
    const res = await g.call(`/events/${encodeURIComponent(b.googleEventId)}`, { method: "PATCH", body });
    if (res.ok) {
      // A session someone deleted in Google comes back as "cancelled": put it back.
      const ev = (await res.json()) as { status?: string };
      if (ev.status !== "cancelled") return true;
      await g.call(`/events/${encodeURIComponent(b.googleEventId)}`, { method: "PATCH", body: JSON.stringify({ status: "confirmed" }) });
      return true;
    }
    if (res.status !== 404 && res.status !== 410) throw new Error(`Google: ${res.status}`);
  }
  const res = await g.call("/events", { method: "POST", body });
  if (!res.ok) throw new Error(`Google: ${res.status} ${await res.text()}`);
  const ev = (await res.json()) as { id: string };
  await db.booking.update({ where: { id: b.id }, data: { googleEventId: ev.id } });
  return true;
}

/** Removes events for bookings that are about to be deleted. */
export async function removeGoogleEvents(studioId: string, eventIds: (string | null)[]) {
  const ids = eventIds.filter(Boolean) as string[];
  if (!ids.length) return;
  try {
    const g = await connection(studioId);
    if (!g) return;
    await Promise.all(ids.map((id) => g.call(`/events/${encodeURIComponent(id)}`, { method: "DELETE" })));
  } catch (e) {
    console.error("Google Calendar delete failed", e);
  }
}

// One sync at a time per booking, so two quick saves can't both add an event.
const queue = new Map<string, Promise<unknown>>();

/** Syncs these bookings after the page has been sent, so saving never waits on Google. */
export function syncSoon(...bookingIds: string[]) {
  if (!googleConfigured() || !bookingIds.length) return;
  after(async () => {
    for (const id of bookingIds) {
      const run = (queue.get(id) ?? Promise.resolve()).then(() => syncBooking(id)).catch((e) => console.error("Google Calendar sync failed", id, e));
      queue.set(id, run);
      await run;
      if (queue.get(id) === run) queue.delete(id);
    }
  });
}

export type BusyTime = { id: string; title: string; startsAt: Date; endsAt: Date; allDay: boolean; href: string | null };

/** Busy times on the Google calendar between two dates, leaving out the CRM's own sessions and "free" events. */
export async function googleBusy(studioId: string, from: Date, to: Date): Promise<BusyTime[]> {
  try {
    const g = await connection(studioId);
    if (!g) return [];
    const q = new URLSearchParams({ timeMin: from.toISOString(), timeMax: to.toISOString(), singleEvents: "true", orderBy: "startTime", maxResults: "250" });
    const res = await g.call(`/events?${q}`);
    if (!res.ok) return [];
    const j = (await res.json()) as { items?: { id: string; status?: string; summary?: string; transparency?: string; htmlLink?: string; start?: { date?: string; dateTime?: string }; end?: { date?: string; dateTime?: string }; extendedProperties?: { private?: Record<string, string> } }[] };
    return (j.items ?? [])
      .filter((e) => (e.start?.dateTime || e.start?.date) && e.status !== "cancelled" && e.transparency !== "transparent" && !e.extendedProperties?.private?.crmBookingId)
      .map((e) => {
        const allDay = !e.start?.dateTime;
        const startsAt = allDay ? parseLocal(e.start?.date ?? "")! : new Date(e.start!.dateTime!);
        const endsAt = allDay ? parseLocal(e.end?.date ?? "")! : new Date(e.end!.dateTime!);
        return { id: `google:${e.id}`, title: e.summary ?? "Busy", startsAt, endsAt, allDay, href: e.htmlLink ?? null };
      });
  } catch (e) {
    console.error("Google Calendar read failed", e);
    return [];
  }
}

/** Clash warnings from the Google calendar, worded like the CRM's own. */
export async function googleConflicts(studioId: string, startsAt: Date, endsAt: Date) {
  const busy = await googleBusy(studioId, startsAt, endsAt);
  return busy.map((e) => `Your Google Calendar has “${e.title}” ${e.allDay ? "that day" : `${fmtDateTime(e.startsAt)} to ${fmtTime(e.endsAt)}`}`);
}

/**
 * Daily catch-up: syncs upcoming sessions changed since the last run (including ones changed by
 * a payment or the booking page), adds any that are missing, and removes cancelled ones.
 */
export async function catchUpGoogle(now = new Date()) {
  if (!googleConfigured()) return 0;
  const studios = await db.studio.findMany({ where: { googleRefreshToken: { not: null } }, select: { id: true, googleSyncedAt: true } });
  let n = 0;
  for (const s of studios) {
    const since = s.googleSyncedAt ?? new Date(0);
    const list = await db.booking.findMany({
      where: {
        studioId: s.id,
        endsAt: { gt: new Date(now.getTime() - 864e5) },
        startsAt: { lt: new Date(now.getTime() + 365 * 864e5) },
        OR: [
          { updatedAt: { gt: since } },
          { googleEventId: null, status: { in: ["HOLD", "CONFIRMED"] } },
          { googleEventId: { not: null }, status: { in: [...INACTIVE_BOOKING, "REQUESTED"] } },
        ],
      },
      select: { id: true },
      take: 500,
    });
    try {
      for (const b of list) { await syncBooking(b.id); n++; }
      await db.studio.update({ where: { id: s.id }, data: { googleSyncedAt: now } });
    } catch (e) {
      console.error("Google Calendar catch-up failed", s.id, e);
    }
  }
  return n;
}
