import { requireRolePage } from "@/lib/auth";
import { format } from "@/lib/format";
import { dollars, toCsv } from "@/lib/reports";
import { taxYear } from "@/lib/tax";

/** One-page year summary for the accountant: income, sales tax, expenses by tax line, profit and 1099s. */
export async function GET(req: Request) {
  const user = await requireRolePage("ADMIN");
  const year = Number(new URL(req.url).searchParams.get("year")) || Number(format(new Date(), "yyyy"));
  const t = await taxYear(user.studioId, year);
  const csv = toCsv([
    [`${t.studio.name}: tax year ${year}`],
    [],
    ["Income"],
    ["Payments received", dollars(t.gross)],
    ["Refunds", dollars(-t.refunds)],
    ["Royalties, points, sync and licensing (outside invoices)", dollars(t.otherIncomeTotal)],
    ["Net income received", dollars(t.income)],
    ["Of which sales tax collected", dollars(t.salesTax)],
    [],
    ["Expenses", "Tax form line (Schedule C)", "Amount"],
    ...t.categories.map((c) => [c.category, c.line, dollars(c.amount)]),
    ["Total expenses", "", dollars(t.spent)],
    [],
    ["Profit (net income less expenses)", dollars(t.profit)],
    [],
    ["People paid", "Email", "Total paid", "Paid directly (bank, cash, check, Zelle)", "W-9 on file", "Needs 1099-NEC"],
    ...t.payees.map((p) => [p.name, p.email, dollars(p.total), dollars(p.direct), p.w9ReceivedAt ? "yes" : "no", p.needs1099 ? "yes" : "no"]),
    [],
    ["Monthly", "Income", "Expenses", "Profit"],
    ...t.months.map((m) => [m.label, dollars(m.income), dollars(m.spent), dollars(m.income - m.spent)]),
  ]);
  return new Response(csv, { headers: { "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": `attachment; filename="tax-summary-${year}.csv"` } });
}
