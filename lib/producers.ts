import "server-only";
import type { Prisma } from "@prisma/client";
import { db } from "./db";
import { findOrCreateArtist } from "./artists";
import { SONG_TO_ADD } from "./portfolioImport";
import { clientVisitor, sameVisitSince } from "./invoiceViews";
import { appUrl } from "./stripe";

export const producerPageUrl = (token: string) => `${appUrl()}/producer/${token}`;

/** Count a visit to a producer's page (staff and link scanners skipped, reloads within a few minutes are one visit). */
export async function recordProducerPageView(contactId: string, lastOpened: Date | null) {
  if (!(await clientVisitor())) return;
  if (lastOpened && lastOpened >= sameVisitSince()) return;
  await db.contact.update({ where: { id: contactId }, data: { producerPageOpenedAt: new Date(), producerPageVisits: { increment: 1 } } });
}

/** Projects this producer sent: their own pick on the project, or the artist's "Sent by" when the project has none. */
export const sentProjectsWhere = (studioId: string, contactId: string): Prisma.ProjectWhereInput => ({
  studioId,
  OR: [{ referrerId: contactId }, { referrerId: null, artist: { referrerId: contactId } }],
});

/** "DKNTL feat. Zaid Khan" → "DKNTL", "Hawthorn (Heather Scott)" → "Hawthorn": the act's own name. */
export const actName = (name: string) => name.replace(/\s+(feat\.?|ft\.?|featuring)\s.*$/i, "").replace(/\s*\([^)]*\)\s*$/, "").trim();

/**
 * Everything one producer sent, grouped by band: the bands, their projects (newest first) with songs,
 * and the released work in the portfolio for those bands.
 */
export async function producerWork(studioId: string, contactId: string) {
  const [artists, projects, portfolio] = await Promise.all([
    db.artist.findMany({ where: { studioId, referrerId: contactId }, orderBy: { name: "asc" } }),
    db.project.findMany({
      where: sentProjectsWhere(studioId, contactId),
      include: { artist: true, tracks: { orderBy: { sortOrder: "asc" } } },
      orderBy: { updatedAt: "desc" },
    }),
    db.portfolioItem.findMany({ where: { studioId }, orderBy: [{ year: "desc" }, { sortOrder: "asc" }] }),
  ]);
  type Band = { artist: (typeof artists)[number] | null; projects: typeof projects; released: typeof portfolio };
  const bands = new Map<string, Band>(artists.map((a) => [a.id, { artist: a, projects: [], released: [] }]));
  for (const p of projects) {
    const key = p.artistId ?? "";
    if (!bands.has(key)) bands.set(key, { artist: p.artist, projects: [], released: [] });
    bands.get(key)!.projects.push(p);
  }
  for (const item of portfolio) {
    if (item.title === SONG_TO_ADD) continue;
    const name = actName(item.artist).toLowerCase();
    const band = [...bands.values()].find((b) => (item.projectId && b.projects.some((p) => p.id === item.projectId)) || (b.artist && actName(b.artist.name).toLowerCase() === name));
    band?.released.push(item);
  }
  // Bands first by name; projects with no band at the end.
  const list = [...bands.values()].sort((x, y) => (x.artist ? 0 : 1) - (y.artist ? 0 : 1) || (x.artist?.name ?? "").localeCompare(y.artist?.name ?? ""));
  return { bands: list, projects };
}

/** Who the portfolio credits say sent the work: "Mastered · Blackheart Sound" → "Blackheart Sound", with the acts under each. */
export async function creditSources(studioId: string) {
  const items = await db.portfolioItem.findMany({ where: { studioId, role: { contains: "·" } }, select: { artist: true, role: true } });
  const sources = new Map<string, Set<string>>();
  for (const i of items) {
    const source = sourceOf(i.role);
    if (!source) continue;
    if (!sources.has(source)) sources.set(source, new Set());
    sources.get(source)!.add(actName(i.artist));
  }
  return [...sources.entries()].map(([name, acts]) => ({ name, acts: [...acts].sort() })).sort((a, b) => b.acts.length - a.acts.length);
}

function sourceOf(role: string | null) {
  const source = role?.split("·")[1]?.replace(/\s*\([^)]*\)\s*$/, "").trim();
  return source && !/^other$/i.test(source) ? source : null;
}

/**
 * Sets "Sent by" to this producer on every band the portfolio credits to the source, adding the band to
 * Artists if it isn't there. Bands already sent by someone else are left alone.
 */
export async function assignFromCredits(studioId: string, contactId: string, source: string) {
  const acts = (await creditSources(studioId)).find((s) => s.name.toLowerCase() === source.toLowerCase())?.acts ?? [];
  let assigned = 0;
  let added = 0;
  let skipped = 0;
  for (const name of acts) {
    const existed = await db.artist.findFirst({ where: { studioId, name: { equals: name, mode: "insensitive" } }, select: { id: true } });
    const a = await findOrCreateArtist(db, studioId, name, "Band");
    if (!existed) added++;
    if (a.referrerId && a.referrerId !== contactId) skipped++;
    else if (a.referrerId !== contactId) {
      await db.artist.update({ where: { id: a.id }, data: { referrerId: contactId } });
      assigned++;
    }
  }
  return { assigned, added, skipped };
}
