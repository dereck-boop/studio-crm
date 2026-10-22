import { randomBytes } from "crypto";
import { NextResponse } from "next/server";
import { requireRole } from "@/lib/auth";
import { authUrl, googleConfigured } from "@/lib/google";
import { appUrl } from "@/lib/stripe";

/** Sends the owner to Google to allow calendar access. */
export async function GET() {
  await requireRole("OWNER");
  if (!googleConfigured()) return NextResponse.redirect(`${appUrl()}/settings?google=not_configured#google`);
  const state = randomBytes(16).toString("base64url");
  const res = NextResponse.redirect(authUrl(state));
  res.cookies.set("google_oauth_state", state, { httpOnly: true, secure: process.env.NODE_ENV === "production", sameSite: "lax", path: "/api/google", maxAge: 600 });
  return res;
}
