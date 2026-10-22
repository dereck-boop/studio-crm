import { addDays } from "date-fns";
import { db } from "./db";
import { sendTemplate } from "./email";
import { fullName } from "./format";
import { clientPageUrl } from "./clientPage";
import { appUrl } from "./stripe";

const reviewLine = (url: string | null) => (url ? `If you enjoyed working together, a quick Google review helps a small studio more than you'd think:\n${url}` : "");

/** The morning after a project is marked Delivered: thank the client, ask for the release date and a review. */
export async function sendWrapUps(today: Date) {
  const projects = await db.project.findMany({
    where: { status: { in: ["DELIVERED", "CLOSED"] }, wrapUpSentAt: null, deliveredAt: { not: null, lt: today } },
    include: { client: true, studio: true },
  });
  let n = 0;
  for (const p of projects) {
    const r = await sendTemplate({
      studioId: p.studioId,
      key: "project_wrapup",
      to: p.client?.email,
      entity: { type: "project", id: p.id },
      vars: { client_name: p.client?.firstName, project: p.name, review_line: reviewLine(p.studio.reviewUrl), booking_link: `${appUrl()}/book/${p.studio.slug}`, client_page: await clientPageUrl(p.clientId) },
    });
    // Stamped even when there's no client email or the email is off, so it isn't retried every day.
    await db.project.update({ where: { id: p.id }, data: { wrapUpSentAt: new Date() } });
    if (r.sent) n++;
  }
  return n;
}

/** On release day (a Release event tied to a project), congratulate the client. */
export async function sendReleaseCheckIns(today: Date) {
  const events = await db.event.findMany({
    where: { kind: "Release", checkInSentAt: null, projectId: { not: null }, startsAt: { gte: today, lt: addDays(today, 1) } },
    include: { project: { include: { client: true, studio: true } } },
  });
  let n = 0;
  for (const e of events) {
    const p = e.project!;
    const r = await sendTemplate({
      studioId: e.studioId,
      key: "release_checkin",
      to: p.client?.email,
      entity: { type: "project", id: p.id },
      vars: { client_name: p.client?.firstName, project: p.name, review_line: reviewLine(p.studio.reviewUrl), booking_link: `${appUrl()}/book/${p.studio.slug}` },
    });
    await db.event.update({ where: { id: e.id }, data: { checkInSentAt: new Date() } });
    if (r.sent) n++;
  }
  return n;
}

/**
 * Clients worth checking in with: they've paid the studio before, but there's been no session,
 * invoice or payment for `months` months. Best clients first.
 */
export async function winBackList(studioId: string, months = 6) {
  const cutoff = addDays(new Date(), -Math.round(months * 30.4));
  const contacts = await db.contact.findMany({
    where: { studioId, invoices: { some: { amountPaid: { gt: 0 } } } },
    include: {
      invoices: { select: { amountPaid: true, issueDate: true, paidAt: true } },
      bookings: { select: { startsAt: true }, orderBy: { startsAt: "desc" }, take: 1 },
      projects: { select: { name: true, updatedAt: true }, orderBy: { updatedAt: "desc" }, take: 1 },
    },
  });
  return contacts
    .map((c) => {
      const dates = [...c.invoices.flatMap((i) => [i.issueDate, i.paidAt]), c.bookings[0]?.startsAt].filter(Boolean) as Date[];
      const lastSeen = new Date(Math.max(...dates.map((d) => d.getTime())));
      return { id: c.id, name: fullName(c), firstName: c.firstName, email: c.email, source: c.source, lifetime: c.invoices.reduce((s, i) => s + i.amountPaid, 0), lastSeen, lastProject: c.projects[0]?.name ?? null };
    })
    .filter((c) => c.lastSeen < cutoff)
    .sort((a, b) => b.lifetime - a.lifetime);
}

/** Where paying clients come from: contacts grouped by how they found the studio, with what they've paid. */
export async function sourcesReport(studioId: string) {
  const contacts = await db.contact.findMany({ where: { studioId }, select: { source: true, invoices: { select: { amountPaid: true } } } });
  const rows = new Map<string, { clients: number; paying: number; paid: number }>();
  for (const c of contacts) {
    const key = c.source?.replace(/^Web form: .*/, "Web form") || "Not recorded";
    const paid = c.invoices.reduce((s, i) => s + i.amountPaid, 0);
    const r = rows.get(key) ?? { clients: 0, paying: 0, paid: 0 };
    r.clients++;
    if (paid > 0) r.paying++;
    r.paid += paid;
    rows.set(key, r);
  }
  return [...rows.entries()].map(([source, r]) => ({ source, ...r })).sort((a, b) => b.paid - a.paid);
}
