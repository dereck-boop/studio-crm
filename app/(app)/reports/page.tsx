import Link from "next/link";
import { db } from "@/lib/db";
import { requireRolePage } from "@/lib/auth";
import { fmtDate, format, fullName, money, titleCase } from "@/lib/format";
import { AGING_BUCKETS, openInvoices, paymentsInYear } from "@/lib/reports";
import { Card, PageHeader } from "@/components/ui";
import { MoneyOutlook } from "@/components/MoneyOutlook";
import { moneyOutlook } from "@/lib/outlook";

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

export const metadata = { title: "Reports" };

/** Money reports: who owes what and how late, payments by month and method, and top clients / artists. */
export default async function ReportsPage({ searchParams }: { searchParams: Promise<{ year?: string }> }) {
  const user = await requireRolePage("ADMIN");
  const thisYear = Number(format(new Date(), "yyyy"));
  const year = Number((await searchParams).year) || thisYear;
  const [open, payments, first, outlook] = await Promise.all([
    openInvoices(user.studioId),
    paymentsInYear(user.studioId, year),
    db.payment.findFirst({ where: { studioId: user.studioId }, orderBy: { receivedAt: "asc" }, select: { receivedAt: true } }),
    moneyOutlook(user.studioId),
  ]);
  const firstYear = first ? Math.min(Number(format(first.receivedAt, "yyyy")), thisYear) : thisYear;
  const years = Array.from({ length: thisYear - firstYear + 1 }, (_, i) => thisYear - i);

  const buckets = AGING_BUCKETS.map((label, n) => ({ label, items: open.filter((i) => i.bucket === n) }));
  const owed = open.reduce((s, i) => s + i.owed, 0);
  const byMonth = MONTHS.map((_, m) => payments.filter((p) => p.month === m).reduce((s, p) => s + p.net, 0));
  const total = byMonth.reduce((s, v) => s + v, 0);
  const sum = (key: (p: (typeof payments)[number]) => string | null) => {
    const m = new Map<string, number>();
    for (const p of payments) { const k = key(p); if (k) m.set(k, (m.get(k) ?? 0) + p.net); }
    return [...m.entries()].sort((a, b) => b[1] - a[1]);
  };
  const byMethod = sum((p) => (p.method === "STRIPE" ? "Card (Stripe)" : titleCase(p.method)));
  const byClient = sum((p) => p.client).slice(0, 10);
  const byArtist = sum((p) => p.artist).slice(0, 10);

  return (
    <>
      <PageHeader
        title="Reports"
        subtitle="Payments are counted when received, less refunds."
        actions={
          <>
            <form className="flex gap-2">
              <select aria-label="Year" name="year" defaultValue={year} className="input w-auto">{years.map((y) => <option key={y} value={y}>{y}</option>)}</select>
              <button className="btn-secondary">Show</button>
            </form>
            <a href={`/reports/payments.csv?year=${year}`} className="btn-secondary">Payments CSV ({year})</a>
            <a href={`/reports/invoices.csv?year=${year}`} className="btn-secondary">Invoices CSV ({year})</a>
            <Link href="/reports/clients" className="btn-secondary">Repeat business</Link>
            <Link href={`/reports/tax?year=${year}`} className="btn-secondary">Tax time</Link>
          </>
        }
      />
      <div className="space-y-6">
        <div id="outlook" className="scroll-mt-6"><MoneyOutlook outlook={outlook} /></div>
        <Card title={`Who owes what · ${money(owed)} open`}>
          <div className="mb-4 grid gap-3 sm:grid-cols-5">
            {buckets.map((b, n) => (
              <div key={b.label} className={`rounded-lg p-3 ${n >= 2 && b.items.length ? "bg-red-50" : n === 1 && b.items.length ? "bg-amber-50" : "bg-gray-50"}`}>
                <div className="text-xs text-gray-500">{b.label}</div>
                <div className="text-lg font-semibold">{money(b.items.reduce((s, i) => s + i.owed, 0))}</div>
                <div className="text-xs text-gray-500">{b.items.length} invoice{b.items.length === 1 ? "" : "s"}</div>
              </div>
            ))}
          </div>
          {open.length === 0 ? <p className="text-sm text-gray-500">Nothing outstanding.</p> : (
            <div className="overflow-x-auto">
              <table className="data-table">
                <thead><tr><th>Invoice</th><th>Client</th><th>Due</th><th>Status</th><th>Reminders</th><th className="text-right">Owed</th></tr></thead>
                <tbody>
                  {open.map((i) => (
                    <tr key={i.id}>
                      <td><Link href={`/invoices/${i.id}`} className="link">{i.number}</Link></td>
                      <td>{i.contact ? fullName(i.contact) : "—"}</td>
                      <td>{fmtDate(i.dueDate)}</td>
                      <td>{AGING_BUCKETS[i.bucket]}</td>
                      <td className="text-xs text-gray-500">{i.remindersPaused ? "paused" : i.reminderCount ? `${i.reminderCount} sent, last ${fmtDate(i.lastReminderAt)}` : "none yet"}</td>
                      <td className="text-right tabular-nums">{money(i.owed)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Card>

        <div className="grid gap-6 lg:grid-cols-2">
          <Card title={`Payments received in ${year} · ${money(total)}`}>
            <table className="data-table">
              <tbody>
                {MONTHS.map((m, i) => <tr key={m}><td>{m}</td><td className="text-right tabular-nums">{byMonth[i] ? money(byMonth[i]) : "—"}</td></tr>)}
              </tbody>
            </table>
          </Card>
          <div className="space-y-6">
            <Card title="By payment method"><Ranked rows={byMethod} empty="No payments this year." /></Card>
            <Card title="Top clients"><Ranked rows={byClient} empty="No payments this year." /></Card>
            <Card title="Top bands & artists"><Ranked rows={byArtist} empty="No payments on invoices linked to a band or artist's project this year." /></Card>
          </div>
        </div>
      </div>
    </>
  );
}

function Ranked({ rows, empty }: { rows: [string, number][]; empty: string }) {
  if (!rows.length) return <p className="text-sm text-gray-500">{empty}</p>;
  return (
    <ul className="divide-y divide-gray-100 text-sm">
      {rows.map(([k, v]) => <li key={k} className="flex justify-between py-1.5"><span>{k}</span><span className="tabular-nums">{money(v)}</span></li>)}
    </ul>
  );
}
