import { NextResponse, type NextRequest } from "next/server";
import { db } from "@/lib/db";
import { appUrl } from "@/lib/stripe";
import { ATTRIBUTION_DAYS, destinationUrl, LINK_COOKIE } from "@/lib/links";

const BOT = /bot|crawl|spider|preview|facebookexternalhit|slurp|whatsapp|telegram|discord|linkedin/i;

/** A tracked link: counts the click, remembers it for 30 days, and sends the visitor on. */
export async function GET(req: NextRequest, { params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const link = await db.trackedLink.findUnique({ where: { slug }, include: { studio: { select: { email: true } } } });
  if (!link) return NextResponse.redirect(appUrl());
  // Link previews in apps aren't people: don't count them.
  if (!BOT.test(req.headers.get("user-agent") ?? "")) {
    await db.$transaction([
      db.trackedLink.update({ where: { id: link.id }, data: { clicks: { increment: 1 } } }),
      db.linkClick.create({ data: { linkId: link.id, referrer: req.headers.get("referer")?.slice(0, 300) ?? null } }),
    ]);
  }
  const res = NextResponse.redirect(destinationUrl(link, link.studio.email), 302);
  res.cookies.set(LINK_COOKIE, link.id, { httpOnly: true, secure: process.env.NODE_ENV === "production", sameSite: "lax", path: "/", maxAge: ATTRIBUTION_DAYS * 864e2 });
  return res;
}
