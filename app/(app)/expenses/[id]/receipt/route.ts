import { db } from "@/lib/db";
import { requireRolePage } from "@/lib/auth";

/** The receipt photo or PDF, shown in the browser. */
export async function GET(_: Request, { params }: { params: Promise<{ id: string }> }) {
  const user = await requireRolePage("ADMIN");
  const { id } = await params;
  const r = await db.expenseReceipt.findFirst({ where: { expenseId: id, expense: { studioId: user.studioId } } });
  if (!r) return new Response("Not found", { status: 404 });
  return new Response(Buffer.from(r.data), { headers: { "Content-Type": r.mimeType, "Content-Disposition": `inline; filename="${r.name.replace(/"/g, "")}"`, "Cache-Control": "private, max-age=3600" } });
}
