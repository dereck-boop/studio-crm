import { randomBytes } from "crypto";
import { cookies } from "next/headers";
import { db } from "./db";
import { appUrl } from "./stripe";

/** Cookies set by /go/<slug> and /r/<code>, read when a booking request or web form comes in. */
export const LINK_COOKIE = "qh_link";
export const REFERRAL_COOKIE = "qh_ref";
export const ATTRIBUTION_DAYS = 30;

export const shortUrl = (slug: string) => `${appUrl()}/go/${slug}`;

/** A short, readable slug: from the label when it's free, else with a few random letters. */
export async function newSlug(label: string) {
  const base = label.toLowerCase().normalize("NFKD").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 24) || "link";
  for (let i = 0; i < 5; i++) {
    const slug = i === 0 ? base : `${base}-${randomBytes(3).toString("hex").slice(0, 4)}`;
    if (!(await db.trackedLink.findUnique({ where: { slug } }))) return slug;
  }
  return `${base}-${randomBytes(6).toString("hex")}`;
}

/**
 * Where a click on the link goes. The ref is added to links into this site and the studio's own
 * website (same domain as its email), so the booking form embedded there can still credit the post.
 */
export function destinationUrl(link: { slug: string; destination: string }, studioEmail: string | null) {
  const raw = link.destination.startsWith("/") ? `${appUrl()}${link.destination}` : link.destination;
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    return appUrl();
  }
  const own = new URL(appUrl()).host;
  const site = studioEmail?.split("@")[1]?.toLowerCase();
  const host = url.host.toLowerCase().replace(/^www\./, "");
  if (url.host === own || (site && (host === site || host.endsWith(`.${site}`)))) url.searchParams.set("ref", link.slug);
  return url.toString();
}

/**
 * The tracked link and referral code behind a form submission: from the hidden form fields (set
 * from ?ref= / ?r= on the page, which also works inside an embed) or, failing that, the cookies.
 */
export async function attribution(fd: FormData, studioId: string) {
  const jar = await cookies();
  const slug = String(fd.get("ref") ?? "").trim();
  const linkId = slug ? (await db.trackedLink.findFirst({ where: { slug, studioId }, select: { id: true } }))?.id : jar.get(LINK_COOKIE)?.value;
  const link = linkId ? await db.trackedLink.findFirst({ where: { id: linkId, studioId }, select: { id: true, platform: true, label: true } }) : null;
  const code = (String(fd.get("referral") ?? "").trim() || jar.get(REFERRAL_COOKIE)?.value || "").toUpperCase();
  const referrer = code ? await db.contact.findFirst({ where: { studioId, referralCode: code }, select: { id: true, firstName: true, lastName: true } }) : null;
  return { link, referralCode: referrer ? code : null, referrer };
}

/** How a contact found the studio, for the contact's "source" field. */
export const sourceFrom = (a: Awaited<ReturnType<typeof attribution>>) =>
  a.referrer ? `Referral: ${[a.referrer.firstName, a.referrer.lastName].filter(Boolean).join(" ")}` : a.link ? `${a.link.platform ?? "Link"}: ${a.link.label}` : null;

/**
 * Per link: clicks, booking requests, leads, the clients it brought in (first link wins) and what
 * they have paid. Clients are matched by the contact's first link, or by the email on a request.
 */
export async function conversionReport(studioId: string) {
  const links = await db.trackedLink.findMany({
    where: { studioId },
    include: {
      bookings: { select: { requestEmail: true, contactId: true, createdAt: true } },
      leads: { select: { email: true, contactId: true, createdAt: true } },
      post: { select: { id: true, title: true } },
    },
    orderBy: { createdAt: "desc" },
  });
  // Each client counts under the first link that brought them in.
  const firstTouch = new Map<string, { linkId: string; at: number }>();
  const touch = (key: string | null | undefined, linkId: string, at: Date) => {
    if (!key) return;
    const prev = firstTouch.get(key);
    if (!prev || at.getTime() < prev.at) firstTouch.set(key, { linkId, at: at.getTime() });
  };
  for (const l of links) {
    for (const b of l.bookings) touch(b.contactId ?? b.requestEmail?.toLowerCase(), l.id, b.createdAt);
    for (const x of l.leads) touch(x.contactId ?? x.email?.toLowerCase(), l.id, x.createdAt);
  }
  const contacts = await db.contact.findMany({
    where: { studioId, OR: [{ firstLinkId: { not: null } }, { id: { in: [...firstTouch.keys()] } }, { email: { in: [...firstTouch.keys()].filter((k) => k.includes("@")), mode: "insensitive" } }] },
    select: { id: true, email: true, firstLinkId: true, invoices: { select: { amountPaid: true } } },
  });
  const byLink = new Map<string, { clients: number; paying: number; paid: number }>();
  for (const c of contacts) {
    const linkId = c.firstLinkId ?? firstTouch.get(c.id)?.linkId ?? (c.email ? firstTouch.get(c.email.toLowerCase())?.linkId : undefined);
    if (!linkId) continue;
    const paid = c.invoices.reduce((s, i) => s + i.amountPaid, 0);
    const row = byLink.get(linkId) ?? { clients: 0, paying: 0, paid: 0 };
    row.clients++;
    if (paid > 0) row.paying++;
    row.paid += paid;
    byLink.set(linkId, row);
  }
  return links.map((l) => {
    const requests = new Set(l.bookings.map((b) => b.contactId ?? b.requestEmail?.toLowerCase() ?? "")).size;
    return { id: l.id, slug: l.slug, label: l.label, platform: l.platform, destination: l.destination, inBio: l.inBio, bioOrder: l.bioOrder, archived: l.archived, clicks: l.clicks, post: l.post, requests, leads: l.leads.length, ...(byLink.get(l.id) ?? { clients: 0, paying: 0, paid: 0 }) };
  });
}

/** The same numbers rolled up by platform. */
export function byPlatform(rows: Awaited<ReturnType<typeof conversionReport>>) {
  const out = new Map<string, { clicks: number; requests: number; leads: number; clients: number; paid: number }>();
  for (const r of rows) {
    const key = r.platform ?? "Other";
    const o = out.get(key) ?? { clicks: 0, requests: 0, leads: 0, clients: 0, paid: 0 };
    o.clicks += r.clicks; o.requests += r.requests; o.leads += r.leads; o.clients += r.clients; o.paid += r.paid;
    out.set(key, o);
  }
  return [...out.entries()].map(([platform, o]) => ({ platform, ...o })).sort((a, b) => b.paid - a.paid || b.requests - a.requests);
}

/** The post's own tracked link to the booking page, made the first time it's needed. */
export async function ensurePostLink(post: { id: string; studioId: string; title: string; platforms: string[]; linkId: string | null }, studioSlug: string) {
  if (post.linkId) return db.trackedLink.findUniqueOrThrow({ where: { id: post.linkId } });
  const link = await db.trackedLink.create({
    data: { studioId: post.studioId, slug: await newSlug(post.title), label: post.title, destination: `/book/${studioSlug}`, platform: post.platforms[0] ?? null },
  });
  await db.contentPost.update({ where: { id: post.id }, data: { linkId: link.id } });
  return link;
}
