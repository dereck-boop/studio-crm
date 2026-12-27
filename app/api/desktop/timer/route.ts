import { revalidatePath } from "next/cache";
import { db } from "@/lib/db";
import { currentUser } from "@/lib/auth";

/** Stops your running timer(s). Used by "Stop timer" in the Mac app's menu bar. Same-site requests only. */
export async function POST(req: Request) {
  const site = req.headers.get("sec-fetch-site");
  const origin = req.headers.get("origin");
  const host = req.headers.get("host");
  let originHost: string | null = null;
  try { originHost = origin ? new URL(origin).host : null; } catch { originHost = null; }
  const sameOrigin = site ? site === "same-origin" : Boolean(originHost && originHost === host);
  if (!sameOrigin) return new Response("Forbidden", { status: 403 });

  const user = await currentUser();
  if (!user) return new Response("Signed out", { status: 401 });
  const { count } = await db.timeEntry.updateMany({ where: { userId: user.id, studioId: user.studioId, endedAt: null }, data: { endedAt: new Date() } });
  revalidatePath("/time");
  return Response.json({ stopped: count });
}
