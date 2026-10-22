import { db } from "@/lib/db";
import { readUnsubscribe } from "@/lib/newsletter";

/** One-click unsubscribe (RFC 8058): mail apps POST here from the List-Unsubscribe header. */
export async function POST(_: Request, { params }: { params: Promise<{ token: string }> }) {
  const id = readUnsubscribe((await params).token);
  if (id) await db.contact.updateMany({ where: { id, unsubscribedAt: null }, data: { unsubscribedAt: new Date() } });
  return new Response(null, { status: 200 });
}
