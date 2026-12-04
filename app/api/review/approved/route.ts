import { createHmac, timingSafeEqual } from "crypto";
import { db } from "@/lib/db";
import { logActivity } from "@/lib/activity";
import { notifyAdmins } from "@/lib/bandPage";
import { notifyStudio } from "@/lib/email";
import { JOB_FOLDERS } from "@/lib/mastering";
import { appUrl } from "@/lib/stripe";

type Approval = {
  event?: string;
  project?: { id?: string; name?: string; artist?: string; client?: string };
  approvedBy?: string;
  approvedAt?: number;
  adminUrl?: string;
  shareUrls?: string[];
  tracks?: { name?: string; version?: number | null; lufs?: number | null; truePeak?: number | null }[];
};

const same = (a?: string | null, b?: string | null) => Boolean(a && b && a.trim().toLowerCase() === b.trim().toLowerCase());
const clean = (u: string) => u.trim().replace(/\/+$/, "").toLowerCase();

/**
 * The review site calls this when a client presses "Approve all" on a project link. Set the same
 * REVIEW_WEBHOOK_SECRET here as APPROVAL_WEBHOOK_SECRET there. The mastering order is found by its
 * review link, or failing that by an exact artist and title match; either way the studio is told.
 */
export async function POST(req: Request) {
  const secret = process.env.REVIEW_WEBHOOK_SECRET;
  if (!secret) return new Response("Review webhook not configured", { status: 501 });
  const raw = await req.text();
  const expected = Buffer.from(createHmac("sha256", secret).update(raw).digest("hex"));
  const given = Buffer.from(req.headers.get("x-review-signature") ?? "");
  if (given.length !== expected.length || !timingSafeEqual(given, expected)) return new Response("Bad signature", { status: 400 });

  let body: Approval;
  try { body = JSON.parse(raw) as Approval; } catch { return new Response("Bad body", { status: 400 }); }
  if (body.event !== "project.approved" || !body.project?.name) return new Response("Ignored", { status: 200 });
  const urls = (body.shareUrls ?? []).filter((u): u is string => typeof u === "string").map(clean);
  const by = String(body.approvedBy ?? "The client").slice(0, 80);
  const p = body.project;

  const open = await db.masteringOrder.findMany({ where: { deliveredAt: null, invoiceId: { not: null } }, orderBy: { createdAt: "desc" }, take: 300 });
  const projects = await db.project.findMany({ where: { id: { in: open.map((o) => o.projectId).filter((v): v is string => Boolean(v)) } }, select: { id: true, reviewUrl: true } });
  const byLink = open.filter((o) => (o.reviewUrl && urls.includes(clean(o.reviewUrl))) || urls.includes(clean(projects.find((x) => x.id === o.projectId)?.reviewUrl ?? "-")));
  const byName = open.filter((o) => same(o.title, p.name) && (same(o.artist, p.artist) || same(o.artist, p.client)));
  const order = byLink[0] ?? (byName.length === 1 ? byName[0] : undefined);

  const trackLines = (body.tracks ?? []).slice(0, 60).map((t, i) => `${i + 1}. ${t.name ?? "?"}${t.version ? ` (v${t.version})` : ""}${typeof t.lufs === "number" ? `  ${t.lufs.toFixed(1)} LUFS` : ""}${typeof t.truePeak === "number" ? `, ${t.truePeak.toFixed(1)} dBTP` : ""}`).join("\n");

  if (!order) {
    // Not a mastering order (a mix, or one made before orders existed): still worth a heads-up.
    const studio = await db.studio.findFirst({ orderBy: { createdAt: "asc" } });
    if (studio) {
      await notifyStudio(studio.id, `Approved on the review site: ${p.artist ? `${p.artist} – ` : ""}${p.name}`, [`${by} approved everything on the review site.`, trackLines, body.adminUrl ?? "", "No open mastering order matched this project, so nothing was changed in the CRM."].filter(Boolean).join("\n\n"));
    }
    return Response.json({ ok: true, matched: false });
  }

  const first = !order.approvedAt;
  await db.masteringOrder.update({ where: { id: order.id }, data: { approvedAt: new Date(), approvedBy: by, reviewUrl: order.reviewUrl ?? body.shareUrls?.[0] ?? null } });
  if (order.projectId) await logActivity({ studioId: order.studioId, entityType: "project", entityId: order.projectId, action: "updated", summary: `${by} approved the masters on the review site` });
  if (first) await notifyAdmins(order.studioId, `Approved: ${order.artist} – ${order.title}`, "/mastering");
  await notifyStudio(
    order.studioId,
    `Approved: ${order.artist} – ${order.title}`,
    [
      `${by} approved the masters for ${order.title}.`,
      trackLines,
      `Formats to deliver: ${order.formats.join(", ") || "Streaming / digital"}${order.altCount ? `, plus ${order.altCount} alternate version${order.altCount === 1 ? "" : "s"}` : ""}`,
      order.dropboxPath ? `Render the final files into:\n${order.dropboxPath}/${JOB_FOLDERS[2]}` : "",
      `Then click Deliver on the Mastering page to send the client their link:\n${appUrl()}/mastering`,
    ].filter(Boolean).join("\n\n"),
  );
  return Response.json({ ok: true, matched: true });
}
