import { db } from "./db";
import { sendEmail } from "./email";
import { appUrl } from "./stripe";
import { isConnectionError, retryOnConnectionError } from "./dbRetry";

// The same failure repeating (a broken page reloaded, a retried webhook) sends one email, not dozens.
const QUIET_MS = 30 * 60 * 1000;
const lastSent = new Map<string, number>();
// Remembered so an alert can still go out while the database is down.
let studioEmail: string | null | undefined;

/** True when the database answers now, waiting through a few retries while it wakes up. */
async function databaseIsBack() {
  try {
    await retryOnConnectionError(() => db.$queryRaw`SELECT 1`, [3000, 7000]);
    return true;
  } catch {
    return false;
  }
}

/**
 * Emails the studio when something fails on the live site, so problems don't sit unnoticed in
 * the Vercel logs. Goes to ALERT_EMAIL if set, else the studio email. Never throws.
 * A database connection blip (Neon waking up, a dropped pooler connection) only gets an email if
 * the database is still unreachable after a short wait; otherwise it's just logged.
 */
export async function reportError(where: string, error: unknown) {
  try {
    if (process.env.NODE_ENV !== "production") return;
    const message = error instanceof Error ? error.message : String(error);
    const key = `${where}:${message.slice(0, 120)}`;
    if (Date.now() - (lastSent.get(key) ?? 0) < QUIET_MS) return;
    if (isConnectionError(error) && (await databaseIsBack())) {
      console.warn(`Database blip at ${where}, it answered again so no alert was sent: ${message}`);
      return;
    }
    lastSent.set(key, Date.now());
    if (!process.env.ALERT_EMAIL && studioEmail === undefined) studioEmail = (await db.studio.findFirst({ select: { email: true } }))?.email ?? null;
    const to = process.env.ALERT_EMAIL || studioEmail;
    if (!to) return;
    const stack = error instanceof Error && error.stack ? `\n\n${error.stack.split("\n").slice(0, 8).join("\n")}` : "";
    await sendEmail({
      to,
      subject: `Studio CRM error: ${where}`.slice(0, 150),
      text: `Something failed on ${appUrl()}.\n\nWhere: ${where}\nWhat: ${message}${stack}\n\nThe full details are in Vercel > studio-crm > Logs. This alert won't repeat for the same error for 30 minutes.`,
    });
  } catch {
    // An alert must never cause a second failure.
  }
}
