import { db } from "./db";
import { sendTemplate } from "./email";
import { appUrl } from "./stripe";
import { creditLines, splitTotal } from "./forms";

// The pure helpers live in lib/forms.ts (no database), so tests and client code can use them too.
export { CREDIT_ROLES, SPLIT_ROLES, PROS, STUDIO_CREDITS, splitTotal, creditLines } from "./forms";

/**
 * The studio's credit line for a project from what it did, e.g. "Recorded and Mixed by Dereck Blackburn at
 * Quiethouse Recording". Without any ticked it falls back to "Recorded at <studio>".
 */
export function studioCreditLine(project: { didTrack: boolean; didMix: boolean; didMaster: boolean }, studio: { name: string; creditName: string | null }) {
  const did = [project.didTrack && "Recorded", project.didMix && "Mixed", project.didMaster && "Mastered"].filter((x): x is string => Boolean(x));
  if (!did.length || !studio.creditName) return `Recorded at ${studio.name}`;
  const what = did.length === 1 ? did[0] : `${did.slice(0, -1).join(", ")} and ${did.at(-1)}`;
  return `${what} by ${studio.creditName} at ${studio.name}`;
}

/** Credits for every song on a project, ready to paste into a distributor or liner notes. */
export function projectCreditsText(project: { name: string; artist?: { name: string } | null }, tracks: { title: string; isrc: string | null; credits: { name: string; role: string }[]; splits: { name: string; role: string; percent: unknown }[] }[], creditLine: string) {
  const parts = tracks.map((t) => {
    const lines = [`${t.title}${t.isrc ? ` (ISRC ${t.isrc})` : ""}`, ...creditLines(t.credits)];
    if (t.splits.length) lines.push(`Written by: ${t.splits.filter((s) => s.role !== "Publisher").map((s) => s.name).join(", ")}`);
    return lines.join("\n");
  });
  return [`${project.artist ? `${project.artist.name}: ` : ""}${project.name}`, ...parts, creditLine].join("\n\n");
}

/**
 * Emails each writer on a song their own link to review and sign the split sheet. Skips anyone
 * already signed or without an email. Returns how many were sent.
 */
export async function sendSplitSheet(trackId: string, userId?: string | null) {
  const t = await db.track.findUniqueOrThrow({ where: { id: trackId }, include: { splits: true, project: { include: { artist: true } } } });
  if (splitTotal(t.splits) !== 100) throw new Error(`The splits add up to ${splitTotal(t.splits)}%. They need to make 100% before sending.`);
  let sent = 0;
  for (const s of t.splits) {
    if (s.signedAt || !s.email) continue;
    const r = await sendTemplate({
      studioId: t.project.studioId,
      key: "split_sheet",
      to: s.email,
      userId,
      entity: { type: "project", id: t.projectId },
      vars: { client_name: s.name.split(" ")[0], song: t.title, artist: t.project.artist?.name ?? t.project.name, link: `${appUrl()}/split/${s.token}` },
    });
    if (r.sent) {
      await db.trackSplit.update({ where: { id: s.id }, data: { sentAt: new Date() } });
      sent++;
    }
  }
  return sent;
}
