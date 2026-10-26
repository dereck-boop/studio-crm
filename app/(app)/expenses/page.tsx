import Link from "next/link";
import { requireRolePage } from "@/lib/auth";
import { fmtDate, format, fullName, money } from "@/lib/format";
import { cardFeesInYear, CARD_FEES, expensesInYear } from "@/lib/expenses";
import { ExpenseForm } from "@/components/ExpenseForm";
import { Badge, Card, Empty, PageHeader, Stat } from "@/components/ui";
import { createExpense } from "./actions";

export const metadata = { title: "Expenses" };

export default async function ExpensesPage({ searchParams }: { searchParams: Promise<{ year?: string; category?: string; projectId?: string; payeeId?: string }> }) {
  const user = await requireRolePage("ADMIN");
  const sp = await searchParams;
  const thisYear = Number(format(new Date(), "yyyy"));
  const year = Number(sp.year) || thisYear;
  const [all, fees] = await Promise.all([expensesInYear(user.studioId, year), cardFeesInYear(user.studioId, year)]);
  const list = sp.category ? all.filter((e) => e.category === sp.category) : all;
  const feeTotal = fees.reduce((s, f) => s + f.amount, 0);
  const byCategory = new Map<string, number>();
  for (const e of all) byCategory.set(e.category, (byCategory.get(e.category) ?? 0) + e.amount);
  if (feeTotal) byCategory.set(CARD_FEES, (byCategory.get(CARD_FEES) ?? 0) + feeTotal);
  const total = [...byCategory.values()].reduce((s, v) => s + v, 0);
  const missing = all.filter((e) => !e.receipt).length;
  const back = sp.projectId ? `/projects/${sp.projectId}` : undefined;

  return (
    <>
      <PageHeader
        title="Expenses"
        subtitle="Everything the studio spends, so you can see real profit and hand your accountant one file."
        actions={
          <>
            <form className="flex gap-2">
              <select aria-label="Year" name="year" defaultValue={year} className="input w-auto">{[thisYear + 1, thisYear, thisYear - 1, thisYear - 2, thisYear - 3].map((y) => <option key={y} value={y}>{y}</option>)}</select>
              <button className="btn-secondary">Show</button>
            </form>
            <a href={`/expenses/export.csv?year=${year}`} className="btn-secondary">Expenses CSV ({year})</a>
            <Link href={`/reports/tax?year=${year}`} className="btn-secondary">Tax time</Link>
          </>
        }
      />
      <div className="mb-6 grid gap-4 sm:grid-cols-3">
        <Stat label={`Spent in ${year}`} value={money(total)} hint={feeTotal ? `incl. ${money(feeTotal)} card fees` : undefined} />
        <Stat label="Expenses logged" value={all.length} />
        <Stat label="Missing a receipt" value={missing} />
      </div>
      <div className="grid gap-6 lg:grid-cols-3">
        <div className="space-y-6 lg:col-span-2">
          <Card title="By category">
            {byCategory.size === 0 ? <p className="text-sm text-gray-500">Nothing logged for {year} yet.</p> : (
              <ul className="divide-y divide-gray-100 text-sm">
                {[...byCategory.entries()].sort((a, b) => b[1] - a[1]).map(([c, v]) => (
                  <li key={c} className="flex justify-between py-1.5">
                    {c === CARD_FEES && !all.some((e) => e.category === c) ? <span>{c} <span className="text-xs text-gray-500">(Stripe, automatic)</span></span> : <Link href={`/expenses?year=${year}&category=${encodeURIComponent(c)}`} className="link">{c}</Link>}
                    <span className="tabular-nums">{money(v)}</span>
                  </li>
                ))}
              </ul>
            )}
          </Card>
          <div className="card overflow-x-auto">
            {sp.category && <div className="flex items-center justify-between border-b border-gray-100 px-4 py-2 text-sm">Showing {sp.category} <Link href={`/expenses?year=${year}`} className="link">Show all</Link></div>}
            {list.length === 0 ? <Empty>No expenses here yet. Add your first on the right; a photo of the receipt is enough.</Empty> : (
              <table className="data-table">
                <thead><tr><th>Date</th><th>Paid to</th><th>Category</th><th>For</th><th className="text-right">Amount</th></tr></thead>
                <tbody>
                  {list.map((e) => (
                    <tr key={e.id}>
                      <td className="whitespace-nowrap">{fmtDate(e.date)}</td>
                      <td><Link href={`/expenses/${e.id}`} className="font-medium link">{e.vendor}</Link>{e.payee && <div className="text-xs text-gray-500">{fullName(e.payee)}</div>}</td>
                      <td className="text-xs">{e.category}</td>
                      <td className="text-xs text-gray-600">{[e.description, e.project?.name].filter(Boolean).join(" · ")}{(e.repeatMonthly || e.repeatOfId) && <span className="ml-1"><Badge>monthly</Badge></span>}{!e.receipt && <span className="ml-1"><Badge tone="amber">no receipt</Badge></span>}</td>
                      <td className="text-right tabular-nums">{money(e.amount)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        </div>
        <Card title="Add an expense">
          <ExpenseForm studioId={user.studioId} action={createExpense} submit="Add expense" defaults={{ projectId: sp.projectId, payeeId: sp.payeeId }} back={back} />
        </Card>
      </div>
    </>
  );
}
