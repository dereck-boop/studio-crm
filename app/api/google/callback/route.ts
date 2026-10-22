import { NextResponse, type NextRequest } from "next/server";
import { db } from "@/lib/db";
import { requireRole } from "@/lib/auth";
import { catchUpGoogle, exchangeCode } from "@/lib/google";
import { appUrl } from "@/lib/stripe";

/** Google sends the owner back here after they allow (or refuse) calendar access. */
export async function GET(req: NextRequest) {
  const user = await requireRole("OWNER");
  const back = (flash: string) => {
    const res = NextResponse.redirect(`${appUrl()}/settings?google=${flash}#google`);
    res.cookies.delete({ name: "google_oauth_state", path: "/api/google" });
    return res;
  };
  const q = req.nextUrl.searchParams;
  if (q.get("error")) return back("denied");
  const state = req.cookies.get("google_oauth_state")?.value;
  if (!state || state !== q.get("state") || !q.get("code")) return back("expired");
  try {
    const { refreshToken, email } = await exchangeCode(q.get("code")!);
    await db.studio.update({ where: { id: user.studioId }, data: { googleRefreshToken: refreshToken, googleEmail: email, googleSyncedAt: null } });
  } catch (e) {
    console.error("Google connect failed", e);
    return back("failed");
  }
  // Put the upcoming sessions on the calendar straight away.
  await catchUpGoogle().catch((e) => console.error(e));
  return back("connected");
}
