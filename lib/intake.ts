import { randomBytes } from "crypto";
import { db } from "./db";
import { sendTemplate } from "./email";
import { fmtDate, fmtTime } from "./format";
import { bookingClient } from "./bookingEmails";
import { appUrl } from "./stripe";

/** The pre-session questionnaire. Answers are stored by key on the booking. */
export const INTAKE_QUESTIONS = [
  { key: "who", label: "Who's coming?", hint: "Names, and what each person plays or sings" },
  { key: "songs", label: "Which songs are we working on?", hint: "Titles, plus tempo (BPM) and key if you know them" },
  { key: "references", label: "Reference tracks", hint: "Links to songs that sound like what you're going for" },
  { key: "goals", label: "What do you want to walk out with?", hint: "e.g. drums and bass for 3 songs, a finished mix, vocals comped" },
  { key: "files", label: "Are you bringing files?", hint: "Stems, beats, session files, a demo. Sample rate if you know it" },
  { key: "lyrics", label: "Lyrics, charts or demos", hint: "Paste them or add a link" },
  { key: "gear", label: "Gear", hint: "What you're bringing, and anything of the studio's you'd like to use" },
  { key: "other", label: "Anything else I should know?", hint: "Parking, accessibility, timing, a guest showing up late…" },
] as const;

export type IntakeAnswers = Partial<Record<(typeof INTAKE_QUESTIONS)[number]["key"], string>>;

/** Emails the client the questionnaire link for a booking (making the link the first time). Never throws. */
export async function sendIntake(bookingId: string, userId?: string | null) {
  try {
    const b = await db.booking.findUnique({ where: { id: bookingId }, include: { contact: true, room: true } });
    if (!b) return { sent: false, error: "Booking not found", to: null };
    const token = b.intakeToken ?? randomBytes(18).toString("base64url");
    if (!b.intakeToken) await db.booking.update({ where: { id: b.id }, data: { intakeToken: token } });
    const client = bookingClient(b);
    const r = await sendTemplate({
      studioId: b.studioId,
      key: "session_intake",
      to: client.email,
      userId,
      entity: { type: "booking", id: b.id },
      vars: { client_name: client.name, date: fmtDate(b.startsAt), time: b.timeTbd ? "" : fmtTime(b.startsAt), room: b.room.name, link: `${appUrl()}/prep/${token}` },
    });
    if (r.sent) await db.booking.update({ where: { id: b.id }, data: { intakeSentAt: new Date() } });
    return { ...r, to: client.email };
  } catch (e) {
    console.error("sendIntake failed", e);
    return { sent: false, error: (e as Error).message, to: null };
  }
}
