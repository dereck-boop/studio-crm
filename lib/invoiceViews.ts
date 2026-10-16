import "server-only";
import { headers } from "next/headers";
import { getSession } from "./auth";
import { db } from "./db";

// Link scanners and preview fetchers (mail security, chat unfurls) aren't the client reading it.
const NOT_A_PERSON = /bot|crawl|spider|slurp|preview|facebookexternalhit|headless|proofpoint|mimecast|barracuda|safelinks|python|curl|wget/i;
// Reloads within this window count as the same visit.
const SAME_VISIT_MS = 5 * 60 * 1000;

/** Log that the client opened an invoice's pay page. Skips anyone signed in to the CRM. */
export async function recordInvoiceView(invoiceId: string) {
  if (await getSession()) return;
  const userAgent = (await headers()).get("user-agent")?.slice(0, 400) || null;
  if (!userAgent || NOT_A_PERSON.test(userAgent)) return;
  const recent = await db.invoiceView.findFirst({
    where: { invoiceId, viewedAt: { gte: new Date(Date.now() - SAME_VISIT_MS) } },
    select: { id: true },
  });
  if (recent) return;
  await db.invoiceView.create({ data: { invoiceId, userAgent } });
}

/** "iPhone", "Android", "Mac", "Windows"… from a user agent, for the private view history. */
export function deviceName(ua: string | null) {
  if (!ua) return "Unknown device";
  if (/iPhone/i.test(ua)) return "iPhone";
  if (/iPad/i.test(ua)) return "iPad";
  if (/Android/i.test(ua)) return "Android";
  if (/Macintosh|Mac OS X/i.test(ua)) return "Mac";
  if (/Windows/i.test(ua)) return "Windows";
  if (/CrOS/i.test(ua)) return "Chromebook";
  if (/Linux/i.test(ua)) return "Linux";
  return "Other device";
}
