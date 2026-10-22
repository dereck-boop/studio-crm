import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { appUrl } from "@/lib/stripe";
import { ATTRIBUTION_DAYS, REFERRAL_COOKIE } from "@/lib/links";

/** A client's referral link: remembers who sent the visitor and opens the booking page. */
export async function GET(_: Request, { params }: { params: Promise<{ code: string }> }) {
  const code = (await params).code.toUpperCase();
  const c = await db.contact.findUnique({ where: { referralCode: code }, select: { studio: { select: { slug: true } } } });
  if (!c) return NextResponse.redirect(appUrl());
  const res = NextResponse.redirect(`${appUrl()}/book/${c.studio.slug}?r=${encodeURIComponent(code)}`, 302);
  res.cookies.set(REFERRAL_COOKIE, code, { httpOnly: true, secure: process.env.NODE_ENV === "production", sameSite: "lax", path: "/", maxAge: ATTRIBUTION_DAYS * 864e2 });
  return res;
}
