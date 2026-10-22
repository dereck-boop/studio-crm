import { randomBytes } from "crypto";
import { NextResponse } from "next/server";
import { requireRole } from "@/lib/auth";
import { youtubeAuthUrl, youtubeConfigured } from "@/lib/social";
import { appUrl } from "@/lib/stripe";

/** Sends the owner to YouTube to allow access to their channel (read only). */
export async function GET() {
  await requireRole("OWNER");
  if (!youtubeConfigured()) return NextResponse.redirect(`${appUrl()}/content/settings?youtube=not_configured`);
  const state = randomBytes(16).toString("base64url");
  const res = NextResponse.redirect(youtubeAuthUrl(state));
  res.cookies.set("youtube_oauth_state", state, { httpOnly: true, secure: process.env.NODE_ENV === "production", sameSite: "lax", path: "/api/youtube", maxAge: 600 });
  return res;
}
