import { db } from "@/lib/db";
import { requireRolePage } from "@/lib/auth";
import { fmtDate, format, fullName, titleCase } from "@/lib/format";
import { balance } from "@/lib/invoices";
import { dollars, toCsv, yearRange } from "@/lib/reports";

/** Every invoice issued in a year with what's been paid and what's still owed. */
export async function GET(req: Request) {
  const user = await requireRolePage("ADMIN");
  const year = Number(new URL(req.url).searchParams.get("year")) || Number(format(new Date(), "yyyy"));
  const { start, end } = yearRange(year);
  const invoices = await db.invoice.findMany({
    where: { studioId: user.studioId, issueDate: { gte: start, lt: end }, status: { not: "DRAFT" } },
    include: { contact: true, project: { include: { artist: true } } },
    orderBy: { issueDate: "asc" },
  });
  const csv = toCsv([
    ["Invoice", "Issued", "Due", "Status", "Client", "Band / artist", "Project", "Total", "Paid", "Owed", "Booking deposit"],
    ...invoices.map((i) => [i.number, fmtDate(i.issueDate), i.dueDate ? fmtDate(i.dueDate) : "", titleCase(i.status), i.contact ? fullName(i.contact) : "", i.project?.artist?.name, i.project?.name, dollars(i.total), dollars(i.amountPaid), dollars(i.status === "VOID" ? 0 : balance(i)), i.isDeposit ? "yes" : ""]),
  ]);
  return new Response(csv, { headers: { "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": `attachment; filename="invoices-${year}.csv"` } });
}
