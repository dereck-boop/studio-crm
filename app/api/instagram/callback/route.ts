import { NextResponse, type NextRequest } from "next/server";
import { requireRole } from "@/lib/auth";
import { connectInstagram } from "@/lib/social";
import { appUrl } from "@/lib/stripe";

/** Instagram sends the owner back here after they allow (or refuse) access. */
export async function GET(req: NextRequest) {
  const user = await requireRole("OWNER");
  const back = (flash: string) => {
    const res = NextResponse.redirect(`${appUrl()}/content/settings?instagram=${flash}`);
    res.cookies.delete({ name: "instagram_oauth_state", path: "/api/instagram" });
    return res;
  };
  const q = req.nextUrl.searchParams;
  if (q.get("error")) return back("denied");
  const state = req.cookies.get("instagram_oauth_state")?.value;
  if (!state || state !== q.get("state") || !q.get("code")) return back("expired");
  try {
    await connectInstagram(user.studioId, q.get("code")!);
  } catch (e) {
    console.error("Instagram connect failed", e);
    return back("failed");
  }
  return back("connected");
}
