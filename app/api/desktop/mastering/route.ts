import { revalidatePath } from "next/cache";
import { db } from "@/lib/db";
import { currentUser } from "@/lib/auth";
import { logActivity } from "@/lib/activity";
import { notifyAdmins } from "@/lib/bandPage";

export const dynamic = "force-dynamic";

/**
 * "Masters from WaveLab" in the Mac app. The app watches each job's Dropbox "03 Masters" folder;
 * when new renders land it asks here which mastering order the folder belongs to (GET), uploads
 * them to review.quiet.house itself, then reports back (POST). Nothing here emails the client:
 * Dereck gets a notification that opens the order with the review email ready to check and send.
 * Runs inside the signed-in app window, so it uses the normal session cookie.
 */

const noStore = { "Cache-Control": "no-store" };
const REVIEW_HOST = "review.quiet.house";

async function admin() {
  const user = await currentUser();
  return user && ["OWNER", "ADMIN"].includes(user.role) ? user : null;
}

const norm = (s: string) => s.trim().replace(/\\/g, "/").replace(/^\/+|\/+$/g, "").replace(/\s+/g, " ").toLowerCase();

const orderLink = (id: string) => `/mastering?order=${encodeURIComponent(id)}#order-${id}`;

/** ?folder=Artist/2027-01 Title (the job folder relative to the watched folder). */
export async function GET(req: Request) {
  const user = await admin();
  if (!user) return Response.json({ error: "Signed out" }, { status: 401, headers: noStore });
  const folder = norm(new URL(req.url).searchParams.get("folder") ?? "");
  if (!folder || folder.split("/").length < 2) return Response.json({ order: null }, { headers: noStore });

  const orders = await db.masteringOrder.findMany({
    where: { studioId: user.studioId, dropboxPath: { not: null } },
    orderBy: { createdAt: "desc" },
    take: 500,
    select: { id: true, artist: true, title: true, dropboxPath: true, approvedAt: true, deliveredAt: true, reviewUrl: true },
  });
  const o = orders.find((x) => {
    const p = norm(x.dropboxPath ?? "");
    return p === folder || p.endsWith(`/${folder}`);
  });
  if (!o) return Response.json({ order: null }, { headers: noStore });
  return Response.json(
    { order: { id: o.id, artist: o.artist, title: o.title, finals: Boolean(o.approvedAt || o.deliveredAt), delivered: Boolean(o.deliveredAt), hasReviewLink: Boolean(o.reviewUrl) } },
    { headers: noStore },
  );
}

type Report = { orderId?: string; finals?: boolean; reviewUrl?: string; newTracks?: string[]; newVersions?: string[]; files?: string[] };

const names = (v: unknown) => (Array.isArray(v) ? v.filter((x): x is string => typeof x === "string").map((x) => x.slice(0, 200)).slice(0, 100) : []);
const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;

export async function POST(req: Request) {
  const site = req.headers.get("sec-fetch-site");
  const origin = req.headers.get("origin");
  let originHost: string | null = null;
  try { originHost = origin ? new URL(origin).host : null; } catch { originHost = null; }
  if (!(site ? site === "same-origin" : Boolean(originHost && originHost === req.headers.get("host")))) return new Response("Forbidden", { status: 403 });

  const user = await admin();
  if (!user) return new Response("Signed out", { status: 401 });
  let body: Report;
  try { body = (await req.json()) as Report; } catch { return new Response("Bad body", { status: 400 }); }
  const o = body.orderId ? await db.masteringOrder.findFirst({ where: { id: String(body.orderId), studioId: user.studioId } }) : null;
  if (!o) return new Response("No such order", { status: 404 });
  const job = `${o.artist} – ${o.title}`;

  if (body.finals) {
    const files = names(body.files);
    const title = o.deliveredAt
      ? `New files in ${job}'s masters folder (already delivered)`
      : `Finals rendered for ${job}: ${plural(files.length, "file")} in 03 Masters. Ready to deliver.`;
    await notifyAdmins(o.studioId, title, orderLink(o.id));
    if (o.projectId) await logActivity({ studioId: o.studioId, userId: user.id, entityType: "project", entityId: o.projectId, action: "updated", summary: `Final masters rendered (${plural(files.length, "file")})` });
    return Response.json({ ok: true });
  }

  let link: URL;
  try { link = new URL(String(body.reviewUrl ?? "")); } catch { return new Response("Bad review link", { status: 400 }); }
  if (link.protocol !== "https:" || link.host !== REVIEW_HOST) return new Response("Bad review link", { status: 400 });
  const reviewUrl = link.toString();
  const tracks = names(body.newTracks);
  const versions = names(body.newVersions);

  // A link already on the order is the one the client has; new versions show up behind it too.
  if (!o.reviewUrl) {
    await db.masteringOrder.update({ where: { id: o.id }, data: { reviewUrl } });
    if (o.projectId) await db.project.updateMany({ where: { id: o.projectId, studioId: o.studioId, reviewUrl: null }, data: { reviewUrl } });
  }
  const what = [tracks.length ? plural(tracks.length, "new song") : "", versions.length ? plural(versions.length, "new version") : ""].filter(Boolean).join(", ") || "new files";
  await notifyAdmins(o.studioId, `Masters on the review site: ${job} (${what}). Listen, then email the client.`, orderLink(o.id));
  if (o.projectId) await logActivity({ studioId: o.studioId, userId: user.id, entityType: "project", entityId: o.projectId, action: "updated", summary: `Masters uploaded to the review site from WaveLab (${what})` });
  revalidatePath("/mastering");
  return Response.json({ ok: true, reviewUrl: o.reviewUrl ?? reviewUrl });
}
