import { requireRolePage } from "@/lib/auth";
import { fmtDate, format, fullName } from "@/lib/format";
import { dollars, toCsv } from "@/lib/reports";
import { expensesInYear, scheduleC } from "@/lib/expenses";

/** Every expense in a year, for the accountant. */
export async function GET(req: Request) {
  const user = await requireRolePage("ADMIN");
  const year = Number(new URL(req.url).searchParams.get("year")) || Number(format(new Date(), "yyyy"));
  const rows = (await expensesInYear(user.studioId, year)).reverse();
  const csv = toCsv([
    ["Date", "Paid to", "Category", "Tax form line (Schedule C)", "What for", "Paid with", "Person paid", "Project", "Receipt", "Amount"],
    ...rows.map((e) => [fmtDate(e.date), e.vendor, e.category, scheduleC(e.category), e.description, e.paidWith, e.payee ? fullName(e.payee) : "", e.project?.name, e.receipt ? "yes" : "", dollars(e.amount)]),
    [],
    ["Total", "", "", "", "", "", "", "", "", dollars(rows.reduce((s, e) => s + e.amount, 0))],
  ]);
  return new Response(csv, { headers: { "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": `attachment; filename="expenses-${year}.csv"` } });
}
