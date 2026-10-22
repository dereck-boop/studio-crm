import "server-only";
import { randomBytes } from "crypto";
import { db } from "./db";
import { sendTemplate, type SendResult } from "./email";
import type { TemplateKey } from "./emailTemplates";
import { clientVisitor, sameVisitSince } from "./invoiceViews";
import { appUrl } from "./stripe";

export const REVIEW_URL = "https://review.quiet.house";

export const newPageToken = () => randomBytes(18).toString("base64url");
export const bandPageUrl = (token: string) => `${appUrl()}/band/${token}`;

/** Log that a member opened their band page (one row per visit, staff and link scanners skipped). */
export async function recordBandPageView(artistId: string, contactId: string) {
  const userAgent = await clientVisitor();
  if (!userAgent) return;
  const recent = await db.bandPageView.findFirst({ where: { artistId, contactId, viewedAt: { gte: sameVisitSince() } }, select: { id: true } });
  if (!recent) await db.bandPageView.create({ data: { artistId, contactId, userAgent } });
}

/** Emails every member who has a band page link. Returns how many emails went out. */
export async function emailBand(artistId: string, key: TemplateKey, vars: Record<string, string | null | undefined>, userId?: string | null) {
  const a = await db.artist.findUniqueOrThrow({ where: { id: artistId }, include: { members: { where: { pageToken: { not: null } }, include: { contact: true } } } });
  const results: SendResult[] = [];
  for (const m of a.members) {
    if (!m.contact.email) continue;
    results.push(await sendTemplate({
      studioId: a.studioId,
      key,
      to: m.contact.email,
      userId,
      entity: { type: "artist", id: a.id },
      vars: { client_name: m.contact.firstName, artist: a.name, link: bandPageUrl(m.pageToken!), ...vars },
    }));
  }
  return results.filter((r) => r.sent).length;
}

/** A bell notification for the studio's owners and admins. */
export async function notifyAdmins(studioId: string, title: string, href: string) {
  const admins = await db.user.findMany({ where: { studioId, active: true, role: { in: ["OWNER", "ADMIN"] } } });
  await db.notification.createMany({ data: admins.map((u) => ({ studioId, userId: u.id, title, href })) });
}
