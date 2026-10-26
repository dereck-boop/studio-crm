import Link from "next/link";
import { requireRolePage } from "@/lib/auth";
import { db } from "@/lib/db";
import { fmtDate, format, money } from "@/lib/format";
import { taxYear } from "@/lib/tax";
import { stripe } from "@/lib/stripe";
import { Badge, Card, PageHeader, Stat } from "@/components/ui";
import { fetchCardFees, setW9 } from "./actions";

export const metadata = { title: "Tax Time" };

/** Tax time: the year's numbers, the files the accountant wants, and who needs a 1099. */
export default async function TaxPage({ searchParams }: { searchParams: Promise<{ year?: string }> }) {
  const user = await requireRolePage("ADMIN");
  const thisYear = Number(format(new Date(), "yyyy"));
  // Until April the year being filed is last year.
  const year = Number((await searchParams).year) || (Number(format(new Date(), "M")) <= 3 ? thisYear - 1 : thisYear);
  const t = await taxYear(user.studioId, year);
  const missingFees = stripe() ? await db.payment.count({ where: { studioId: user.studioId, method: "STRIPE", feeAmount: null, stripePaymentIntentId: { not: null } } }) : 0;
  const needs = t.payees.filter((p) => p.needs1099);
  const threshold = money(t.studio.contractorThreshold);

  return (
    <>
      <PageHeader
        title={`Tax time · ${year}`}
        subtitle="Your year in one place. Send your accountant the files below; nothing here is filed for you."
        actions={
          <form className="flex gap-2">
            <select aria-label="Year" name="year" defaultValue={year} className="input w-auto">{[thisYear, thisYear - 1, thisYear - 2, thisYear - 3].map((y) => <option key={y} value={y}>{y}</option>)}</select>
            <button className="btn-secondary">Show</button>
          </form>
        }
      />
      <div className="mb-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Stat label="Money in (after refunds)" value={money(t.income)} hint={[t.refunds ? `${money(t.gross)} received, ${money(t.refunds)} refunded` : "", t.otherIncomeTotal ? `incl. ${money(t.otherIncomeTotal)} royalties and licensing` : ""].filter(Boolean).join("; ") || undefined} />
        <Stat label="Money out" value={money(t.spent)} href={`/expenses?year=${year}`} hint="See expenses" />
        <Stat label="Profit" value={<span className={t.profit < 0 ? "text-red-600" : ""}>{money(t.profit)}</span>} />
        <Stat label={`Put aside for taxes (${t.studio.taxSetAsidePercent}%)`} value={money(t.setAside)} hint="Change % in Studio Settings" href="/settings" />
      </div>

      <div className="grid gap-6 lg:grid-cols-3">
        <div className="space-y-6 lg:col-span-2">
          <Card title="Files for your accountant">
            <ul className="space-y-3 text-sm">
              <li className="flex flex-wrap items-center justify-between gap-2"><span><strong>Year summary</strong>: income, sales tax, expenses by tax-form line, profit, people paid, month by month.</span><a href={`/reports/tax/summary.csv?year=${year}`} className="btn-primary btn-sm">Download</a></li>
              <li className="flex flex-wrap items-center justify-between gap-2"><span><strong>Bookkeeping import</strong>: every dollar in and out as transactions. QuickBooks, Wave and Xero can import it.</span><a href={`/reports/tax/bookkeeping.csv?year=${year}`} className="btn-secondary btn-sm">Download</a></li>
              <li className="flex flex-wrap items-center justify-between gap-2"><span><strong>Payments</strong>: each payment received, who paid and how.</span><a href={`/reports/payments.csv?year=${year}`} className="btn-secondary btn-sm">Download</a></li>
              <li className="flex flex-wrap items-center justify-between gap-2"><span><strong>Invoices</strong>: everything billed this year.</span><a href={`/reports/invoices.csv?year=${year}`} className="btn-secondary btn-sm">Download</a></li>
              <li className="flex flex-wrap items-center justify-between gap-2"><span><strong>Expenses</strong>: each expense with its category and whether there&apos;s a receipt.</span><a href={`/expenses/export.csv?year=${year}`} className="btn-secondary btn-sm">Download</a></li>
              <li className="flex flex-wrap items-center justify-between gap-2"><span><strong>Gear list</strong>: what you own and paid, for equipment write-offs and insurance.</span><a href="/equipment/export" className="btn-secondary btn-sm">Download</a></li>
            </ul>
            {t.salesTax > 0 && <p className="mt-4 rounded-md bg-gray-50 p-3 text-sm">About <strong>{money(t.salesTax)}</strong> of the money in was sales tax you collected. It isn&apos;t yours to keep, so it&apos;s taken out before the set-aside above.</p>}
            {missingFees > 0 && (
              <form action={fetchCardFees} className="mt-4 flex flex-wrap items-center gap-3 rounded-md bg-amber-50 p-3 text-sm text-amber-900">
                <span>{missingFees} card payment{missingFees === 1 ? " doesn't" : "s don't"} have Stripe&apos;s fee recorded yet.</span>
                <button className="btn-secondary btn-sm">Look them up</button>
              </form>
            )}
          </Card>

          <Card title={`Spending by tax-form line · ${money(t.spent)}`}>
            {t.categories.length === 0 ? <p className="text-sm text-gray-500">No expenses logged for {year}. <Link href="/expenses" className="link">Add them on the Expenses page</Link>; every one lowers the tax you owe.</p> : (
              <table className="data-table">
                <thead><tr><th>Category</th><th>Where it goes on the tax form</th><th className="text-right">Amount</th></tr></thead>
                <tbody>{t.categories.map((c) => <tr key={c.category}><td>{c.category}</td><td className="text-xs text-gray-500">{c.line}</td><td className="text-right tabular-nums">{money(c.amount)}</td></tr>)}</tbody>
              </table>
            )}
          </Card>

          <Card title="Month by month">
            <table className="data-table">
              <thead><tr><th>Month</th><th className="text-right">In</th><th className="text-right">Out</th><th className="text-right">Profit</th></tr></thead>
              <tbody>
                {t.months.map((m) => (
                  <tr key={m.label}><td>{m.label}</td><td className="text-right tabular-nums">{m.income ? money(m.income) : "—"}</td><td className="text-right tabular-nums">{m.spent ? money(m.spent) : "—"}</td><td className={`text-right tabular-nums ${m.income - m.spent < 0 ? "text-red-600" : ""}`}>{m.income || m.spent ? money(m.income - m.spent) : "—"}</td></tr>
                ))}
              </tbody>
            </table>
          </Card>
        </div>

        <div className="space-y-6">
          <Card title="1099s for people you paid">
            <p className="mb-3 text-sm text-gray-600">If you pay one person {threshold} or more in a year directly (bank, cash, check, Zelle), you send them a 1099-NEC by January 31. Payments by card, PayPal or Venmo don&apos;t count: those companies report them. Get a W-9 from anyone you pay <em>before</em> paying them.</p>
            {t.payees.length === 0 ? <p className="text-sm text-gray-500">No payments to people logged in {year}. When you log a session player or engineer as an expense, pick them as &ldquo;Person paid&rdquo;.</p> : (
              <ul className="divide-y divide-gray-100 text-sm">
                {t.payees.map((p) => (
                  <li key={p.id} className="py-2.5">
                    <div className="flex items-center justify-between gap-2">
                      <Link href={`/contacts/${p.id}`} className="font-medium link">{p.name}</Link>
                      <span className="tabular-nums">{money(p.direct)}</span>
                    </div>
                    <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-gray-500">
                      {p.needs1099 ? <Badge tone="red">needs a 1099</Badge> : <Badge>under {threshold}</Badge>}
                      {p.total !== p.direct && <span>+{money(p.total - p.direct)} by card/app</span>}
                      {p.w9ReceivedAt ? <span>W-9 received {fmtDate(p.w9ReceivedAt)}</span> : <Badge tone="amber">no W-9</Badge>}
                      <form action={setW9}><input type="hidden" name="id" value={p.id} />{p.w9ReceivedAt ? <button name="clear" value="1" className="link">undo</button> : <button className="link">Mark W-9 received</button>}</form>
                    </div>
                  </li>
                ))}
              </ul>
            )}
            {needs.length > 0 && <p className="mt-3 rounded-md bg-red-50 p-3 text-sm text-red-800">{needs.length} {needs.length === 1 ? "person needs" : "people need"} a 1099-NEC for {year}. Give your accountant the year summary (it lists them) or file through IRS IRIS or a service like Track1099.</p>}
            {t.unnamedContractorPayments > 0 && <p className="mt-3 text-xs text-amber-700">{t.unnamedContractorPayments} payment{t.unnamedContractorPayments === 1 ? "" : "s"} to session players or engineers {t.unnamedContractorPayments === 1 ? "has" : "have"} no person picked. <Link href={`/expenses?year=${year}&category=${encodeURIComponent("Session players and engineers")}`} className="link">Fix</Link></p>}
          </Card>
          <Card title="Quarterly estimated taxes">
            <p className="text-sm text-gray-600">Self-employed people usually pay tax four times a year: April 15, June 15, September 15 and January 15. <Link href="/deadlines" className="link">Business Deadlines</Link> reminds you a week before each one. The &ldquo;put aside&rdquo; number above is a rough guide to how much to keep in savings for them.</p>
          </Card>
        </div>
      </div>
    </>
  );
}
