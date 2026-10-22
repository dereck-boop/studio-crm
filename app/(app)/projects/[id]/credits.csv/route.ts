import { db } from "@/lib/db";
import { requireUser } from "@/lib/auth";
import { toCsv } from "@/lib/reports";

/** Every credit and writer split on a project's songs, one row each, for distributors and labels. */
export async function GET(_: Request, { params }: { params: Promise<{ id: string }> }) {
  const user = await requireUser();
  const { id } = await params;
  const p = await db.project.findFirst({ where: { id, studioId: user.studioId }, include: { artist: true, tracks: { orderBy: { sortOrder: "asc" }, include: { credits: { orderBy: { sortOrder: "asc" } }, splits: true } } } });
  if (!p) return new Response("Not found", { status: 404 });
  const csv = toCsv([
    ["Song", "ISRC", "Type", "Name", "Role", "Share %", "PRO", "IPI", "Publisher", "Signed"],
    ...p.tracks.flatMap((t) => [
      ...t.credits.map((c) => [t.title, t.isrc, "Credit", c.name, c.role, "", "", "", "", ""]),
      ...t.splits.map((s) => [t.title, t.isrc, "Writer split", s.name, s.role, Number(s.percent), s.pro, s.ipi, s.publisher, s.signedAt ? s.signedAt.toISOString().slice(0, 10) : ""]),
    ]),
  ]);
  const name = `${p.artist ? `${p.artist.name} - ` : ""}${p.name}`.replace(/[^\w -]/g, "");
  return new Response(csv, { headers: { "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": `attachment; filename="${name} credits.csv"` } });
}
