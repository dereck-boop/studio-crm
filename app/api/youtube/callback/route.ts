import { NextResponse, type NextRequest } from "next/server";
import { requireRole } from "@/lib/auth";
import { connectYouTube } from "@/lib/social";
import { appUrl } from "@/lib/stripe";

/** YouTube sends the owner back here after they allow (or refuse) access. */
export async function GET(req: NextRequest) {
  const user = await requireRole("OWNER");
  const back = (flash: string) => {
    const res = NextResponse.redirect(`${appUrl()}/content/settings?youtube=${flash}`);
    res.cookies.delete({ name: "youtube_oauth_state", path: "/api/youtube" });
    return res;
  };
  const q = req.nextUrl.searchParams;
  if (q.get("error")) return back("denied");
  const state = req.cookies.get("youtube_oauth_state")?.value;
  if (!state || state !== q.get("state") || !q.get("code")) return back("expired");
  try {
    await connectYouTube(user.studioId, q.get("code")!);
  } catch (e) {
    console.error("YouTube connect failed", e);
    return back("failed");
  }
  return back("connected");
}
