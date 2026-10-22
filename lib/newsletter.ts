import "server-only";
import { createHmac, timingSafeEqual } from "crypto";
import type { LeadStatus } from "@prisma/client";
import { db } from "./db";
import { emailConfigured } from "./email";
import { render } from "./renderTemplate";
import { appUrl } from "./stripe";

/** Who a newsletter can go to. Contacts who unsubscribed, or have no email, are always left out. */
export const AUDIENCES = {
  clients: "Past clients (anyone who has paid)",
  leads: "Open leads (not converted or lost)",
  recent: "Clients from the last 12 months",
  lapsed: "Clients not seen in 6+ months",
  network: "My network (session players, engineers, curators…)",
  tag: "Contacts with a tag",
  everyone: "Everyone with an email",
} as const;
export type Audience = keyof typeof AUDIENCES;

const key = () => createHmac("sha256", `unsubscribe:${process.env.AUTH_SECRET ?? ""}`);
const sig = (contactId: string) => key().update(contactId).digest("base64url").slice(0, 22);

export const unsubscribeUrl = (contactId: string) => `${appUrl()}/unsubscribe/${contactId}.${sig(contactId)}`;

/** The contact id in an unsubscribe link, if its signature is right. */
export function readUnsubscribe(token: string) {
  const [id, s] = token.split(".");
  if (!id || !s) return null;
  const want = Buffer.from(sig(id));
  const got = Buffer.from(s);
  return want.length === got.length && timingSafeEqual(want, got) ? id : null;
}

export async function recipients(studioId: string, audience: Audience, tag?: string | null) {
  const base = { studioId, email: { not: null }, unsubscribedAt: null } as const;
  const sixMonths = new Date(Date.now() - 182 * 864e5);
  const year = new Date(Date.now() - 365 * 864e5);
  const where =
    audience === "clients" ? { ...base, invoices: { some: { amountPaid: { gt: 0 } } } }
    : audience === "recent" ? { ...base, invoices: { some: { amountPaid: { gt: 0 }, issueDate: { gte: year } } } }
    : audience === "lapsed" ? { ...base, invoices: { some: { amountPaid: { gt: 0 } }, none: { issueDate: { gte: sixMonths } } }, bookings: { none: { startsAt: { gte: sixMonths } } } }
    : audience === "leads" ? { ...base, leads: { some: { status: { notIn: ["WON", "LOST"] as LeadStatus[] } } } }
    : audience === "network" ? { ...base, networkRole: { not: null } }
    : audience === "tag" ? { ...base, tags: { has: tag ?? "" } }
    : base;
  const list = await db.contact.findMany({ where, select: { id: true, firstName: true, email: true } });
  // One email per address, even if it's on two contacts.
  const seen = new Set<string>();
  return list.filter((c) => {
    const e = c.email!.toLowerCase();
    if (seen.has(e)) return false;
    seen.add(e);
    return true;
  });
}

const escape = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
const html = (text: string) =>
  `<div style="font-family:-apple-system,Segoe UI,Helvetica,Arial,sans-serif;font-size:15px;line-height:1.5;color:#1f2937;max-width:560px">${text.split(/\n{2,}/).map((p) => `<p>${escape(p).replace(/(https?:\/\/[^\s<]+)/g, '<a href="$1">$1</a>').replace(/\n/g, "<br>")}</p>`).join("")}</div>`;

/**
 * Sends a campaign through Resend's batch endpoint, 100 at a time, each with its own unsubscribe
 * link (in the footer and the List-Unsubscribe header). {{first_name}} works in the subject and body.
 */
export async function sendCampaign(campaignId: string) {
  if (!emailConfigured()) throw new Error("Email is not set up (RESEND_API_KEY and EMAIL_FROM).");
  const c = await db.campaign.findUniqueOrThrow({ where: { id: campaignId }, include: { studio: true } });
  if (c.status === "SENT") throw new Error("This newsletter was already sent.");
  const list = await recipients(c.studioId, c.audience as Audience, c.tag);
  if (!list.length) throw new Error("Nobody matches that audience yet.");
  await db.campaign.update({ where: { id: c.id }, data: { status: "SENDING" } });
  let sent = 0;
  for (let i = 0; i < list.length; i += 100) {
    const chunk = list.slice(i, i + 100);
    const emails = chunk.map((r) => {
      const unsub = unsubscribeUrl(r.id);
      const vars = { first_name: r.firstName, studio_name: c.studio.name };
      const text = `${render(c.body, vars)}\n\n${c.studio.emailSignOff || c.studio.name}\n\n—\nYou're getting this because you've worked with or contacted ${c.studio.name}. Unsubscribe: ${unsub}`;
      return { from: process.env.EMAIL_FROM, to: [r.email!], subject: render(c.subject, vars), text, html: html(text), ...(c.studio.email ? { reply_to: c.studio.email } : {}), headers: { "List-Unsubscribe": `<${unsub}/one-click>`, "List-Unsubscribe-Post": "List-Unsubscribe=One-Click" } };
    });
    let error: string | null = null;
    try {
      const res = await fetch(`${process.env.RESEND_API_URL?.replace(/\/emails$/, "") ?? "https://api.resend.com"}/emails/batch`, {
        method: "POST",
        headers: { Authorization: `Bearer ${process.env.RESEND_API_KEY}`, "Content-Type": "application/json" },
        body: JSON.stringify(emails),
      });
      if (!res.ok) error = `Resend ${res.status}: ${(await res.text()).slice(0, 200)}`;
    } catch (e) {
      error = (e as Error).message;
    }
    await db.campaignRecipient.createMany({ data: chunk.map((r) => ({ campaignId: c.id, contactId: r.id, email: r.email!, sentAt: error ? null : new Date(), error })) });
    if (!error) sent += chunk.length;
  }
  await db.campaign.update({ where: { id: c.id }, data: { status: "SENT", sentAt: new Date(), sentCount: sent } });
  return { sent, total: list.length };
}
