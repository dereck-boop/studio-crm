import { randomBytes } from "crypto";
import { NextResponse } from "next/server";
import { requireRole } from "@/lib/auth";
import { instagramAuthUrl, instagramConfigured } from "@/lib/social";
import { appUrl } from "@/lib/stripe";

/** Sends the owner to Instagram to allow access to their professional account. */
export async function GET() {
  await requireRole("OWNER");
  if (!instagramConfigured()) return NextResponse.redirect(`${appUrl()}/content/settings?instagram=not_configured`);
  const state = randomBytes(16).toString("base64url");
  const res = NextResponse.redirect(instagramAuthUrl(state));
  res.cookies.set("instagram_oauth_state", state, { httpOnly: true, secure: process.env.NODE_ENV === "production", sameSite: "lax", path: "/api/instagram", maxAge: 600 });
  return res;
}
