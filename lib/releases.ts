import { addDays } from "date-fns";
import { db } from "./db";

/** The usual release checklist, in days before (−) or after the release date. */
export const RELEASE_STEPS: [days: number, title: string][] = [
  [-42, "Final master approved"],
  [-35, "Artwork finished (3000 × 3000)"],
  [-28, "Uploaded to the distributor with credits, ISRC and UPC"],
  [-28, "Song registered with the PRO and The MLC"],
  [-21, "Pitched to Spotify editorial in Spotify for Artists (at least 7 days out)"],
  [-14, "Pre-save link live and announced"],
  [-14, "Pitched to playlists, blogs and radio"],
  [-7, "Teaser posts start"],
  [0, "Release day post, stories and email"],
  [3, "Behind-the-scenes / making-of post"],
  [7, "Thank playlist adds, share the first numbers"],
  [30, "Check streams, royalties and splits are being paid"],
];

/** Posts the content calendar gets for release week. */
export const RELEASE_POSTS: [days: number, title: string, format: string][] = [
  [-14, "Pre-save announcement", "Reel"],
  [-7, "Teaser: 10 seconds of the hook", "Reel"],
  [0, "It's out: release day post", "Reel"],
  [3, "How we made it: behind the session", "Reel"],
];

export const RELEASE_TYPES = ["Single", "EP", "Album", "Music video"];

/** Creates the checklist, a Release event on the calendar and the release-week post ideas. */
export async function planRelease(releaseId: string) {
  const r = await db.release.findUniqueOrThrow({ where: { id: releaseId }, include: { artist: true } });
  const who = r.artist?.name ?? (r.own ? "my release" : "");
  const label = who ? `${r.title} (${who})` : r.title;
  await db.releaseStep.createMany({ data: RELEASE_STEPS.map(([d, title], i) => ({ releaseId, title, dueDate: addDays(r.releaseDate, d), sortOrder: i })) });
  const event = await db.event.create({
    data: { studioId: r.studioId, title: `Release: ${label}`, kind: "Release", startsAt: r.releaseDate, endsAt: addDays(r.releaseDate, 1), allDay: true, projectId: r.projectId },
  });
  await db.release.update({ where: { id: releaseId }, data: { eventId: event.id } });
  await db.contentPost.createMany({
    data: RELEASE_POSTS.map(([d, title, format]) => ({
      studioId: r.studioId, title: `${title}: ${label}`, pillar: "Client wins", format, platforms: ["Instagram", "TikTok"], status: "IDEA",
      scheduledAt: addDays(r.releaseDate, d), releaseId, projectId: r.projectId, artistId: r.artistId, contactId: r.contactId,
    })),
  });
}

/** Moving the release date moves every step not done yet, the event and the unposted posts by the same number of days. */
export async function moveRelease(releaseId: string, newDate: Date) {
  const r = await db.release.findUniqueOrThrow({ where: { id: releaseId } });
  const shift = newDate.getTime() - r.releaseDate.getTime();
  if (!shift) return;
  const move = (d: Date) => new Date(d.getTime() + shift);
  await db.$transaction(async (tx) => {
    for (const s of await tx.releaseStep.findMany({ where: { releaseId, doneAt: null } })) await tx.releaseStep.update({ where: { id: s.id }, data: { dueDate: move(s.dueDate) } });
    for (const p of await tx.contentPost.findMany({ where: { releaseId, status: { not: "POSTED" }, scheduledAt: { not: null } } })) await tx.contentPost.update({ where: { id: p.id }, data: { scheduledAt: move(p.scheduledAt!) } });
    if (r.eventId) await tx.event.updateMany({ where: { id: r.eventId }, data: { startsAt: newDate, endsAt: addDays(newDate, 1) } });
    await tx.release.update({ where: { id: releaseId }, data: { releaseDate: newDate } });
  });
}
