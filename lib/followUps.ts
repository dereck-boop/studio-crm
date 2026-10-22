import { addDays } from "date-fns";
import { db } from "./db";
import { notifyStudio, sendTemplate } from "./email";
import { fmtDate, fullName } from "./format";
import { clientPageUrl } from "./clientPage";
import { appUrl } from "./stripe";
import { feedbackUrl } from "./testimonials";

const reviewLine = (url: string | null, feedback?: string) =>
  [url ? `If you enjoyed working together, a quick Google review helps a small studio more than you'd think:\n${url}` : "", feedback ? `Or say a few words about working together here (I may share them on my site):\n${feedback}` : ""].filter(Boolean).join("\n\n");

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
      vars: { client_name: p.client?.firstName, project: p.name, review_line: reviewLine(p.studio.reviewUrl, p.clientId ? await feedbackUrl(p.id) : undefined), booking_link: `${appUrl()}/book/${p.studio.slug}`, client_page: await clientPageUrl(p.clientId) },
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

/** A month before a project's keep-until date, remind the studio (once) so files aren't cleared by surprise, or kept forever. */
export async function archiveNotices() {
  const soon = addDays(new Date(), 30);
  const projects = await db.project.findMany({ where: { keepFilesUntil: { not: null, lt: soon }, archiveNoticeAt: null } });
  for (const p of projects) {
    await notifyStudio(p.studioId, `Session files for ${p.name}: keep until ${fmtDate(p.keepFilesUntil)}`, `The session files for ${p.name}${p.archiveLocation ? ` (${p.archiveLocation})` : ""} are due to be cleared on ${fmtDate(p.keepFilesUntil)}.\n\nYou can email the client a heads-up so they can ask for a copy, or push the date back:\n${appUrl()}/projects/${p.id}#files`);
    const admins = await db.user.findMany({ where: { studioId: p.studioId, active: true, role: { in: ["OWNER", "ADMIN"] } }, select: { id: true } });
    await db.notification.createMany({ data: admins.map((u) => ({ studioId: p.studioId, userId: u.id, title: `Session files for ${p.name} kept until ${fmtDate(p.keepFilesUntil)}`, href: `/projects/${p.id}#files` })) });
    await db.project.update({ where: { id: p.id }, data: { archiveNoticeAt: new Date() } });
  }
  return projects.length;
}
