import { db } from "@/lib/db";
import { requireRolePage } from "@/lib/auth";
import { fmtDate, format, money, toDateInput } from "@/lib/format";
import { INCOME_KINDS, lateSources } from "@/lib/royalties";
import { yearRange } from "@/lib/reports";
import { Badge, Card, Empty, Field, PageHeader, Select, Stat } from "@/components/ui";
import { addIncome, addUsualSources, deleteIncome, deleteSource, saveSource } from "./actions";

export const metadata = { title: "Royalties" };

/** Money that arrives outside invoices: performance and mechanical royalties, points, sync fees, distributor payouts. */
export default async function RoyaltiesPage({ searchParams }: { searchParams: Promise<{ year?: string }> }) {
  const user = await requireRolePage("ADMIN");
  const thisYear = Number(format(new Date(), "yyyy"));
  const year = Number((await searchParams).year) || thisYear;
  const { start, end } = yearRange(year);
  const [entries, sources, late, releases, allTime] = await Promise.all([
    db.incomeEntry.findMany({ where: { studioId: user.studioId, date: { gte: start, lt: end } }, include: { source: true, release: true, beat: true }, orderBy: { date: "desc" } }),
    db.incomeSource.findMany({ where: { studioId: user.studioId }, include: { entries: { orderBy: { date: "desc" }, select: { date: true, amount: true } } }, orderBy: { name: "asc" } }),
    lateSources(user.studioId),
    db.release.findMany({ where: { studioId: user.studioId }, orderBy: { releaseDate: "desc" }, take: 50, select: { id: true, title: true } }),
    db.incomeEntry.findMany({ where: { studioId: user.studioId }, select: { songTitle: true, amount: true, release: { select: { title: true } } } }),
  ]);
  const total = entries.reduce((s, e) => s + e.amount, 0);
  const byKind = [...entries.reduce((m, e) => m.set(e.kind, (m.get(e.kind) ?? 0) + e.amount), new Map<string, number>())].sort((a, b) => b[1] - a[1]);
  const bySong = [...allTime.reduce((m, e) => { const k = e.songTitle ?? e.release?.title; return k ? m.set(k, (m.get(k) ?? 0) + e.amount) : m; }, new Map<string, number>())].sort((a, b) => b[1] - a[1]).slice(0, 12);

  return (
    <>
      <PageHeader title="Royalties & licensing" subtitle="Everything paid to you outside invoices. It counts in profit and the tax pack." actions={<form className="flex gap-2"><select aria-label="Year" name="year" defaultValue={year} className="input w-auto">{[thisYear, thisYear - 1, thisYear - 2].map((y) => <option key={y}>{y}</option>)}</select><button className="btn-secondary">Show</button></form>} />
      {late.length > 0 && <div className="mb-6 rounded-md bg-amber-50 px-4 py-3 text-sm text-amber-900">Looks late: {late.map((l) => `${l.name} (last payout ${l.last ? fmtDate(l.last) : "never recorded"})`).join("; ")}. Log in to check the statement, or register the song if it&apos;s missing.</div>}
      <div className="mb-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Stat label={`Received in ${year}`} value={money(total)} />
        {byKind.slice(0, 3).map(([k, v]) => <Stat key={k} label={k} value={money(v)} />)}
      </div>
      <div className="grid gap-6 lg:grid-cols-3">
        <div className="space-y-6 lg:col-span-2">
          <Card title="Payments received">
            {entries.length === 0 ? <Empty>Nothing logged for {year}.</Empty> : (
              <table className="data-table">
                <thead><tr><th>Date</th><th>From</th><th>Song / release</th><th className="text-right">Amount</th><th /></tr></thead>
                <tbody>{entries.map((e) => (
                  <tr key={e.id}>
                    <td className="whitespace-nowrap">{fmtDate(e.date)}</td>
                    <td>{e.source?.name ?? e.kind}<div className="text-xs text-gray-500">{[e.kind !== e.source?.name ? e.kind : null, e.period].filter(Boolean).join(" · ")}</div></td>
                    <td className="text-xs">{e.songTitle ?? e.release?.title ?? e.beat?.title ?? "—"}</td>
                    <td className="text-right tabular-nums">{money(e.amount)}</td>
                    <td><form action={deleteIncome}><input type="hidden" name="id" value={e.id} /><button className="text-xs text-red-600">×</button></form></td>
                  </tr>
                ))}</tbody>
              </table>
            )}
          </Card>
          <Card title="Where it comes from" actions={sources.length < 2 && <form action={addUsualSources}><button className="btn-secondary btn-sm">Add the usual ones</button></form>}>
            {sources.length === 0 ? <Empty>Add the PROs, distributors and labels that pay you, with how often they usually pay. Late payouts get flagged.</Empty> : (
              <ul className="divide-y divide-gray-100">
                {sources.map((s) => (
                  <li key={s.id} className="py-3 text-sm">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-medium">{s.name}</span><span className="text-xs text-gray-500">{s.kind}{s.expectEveryMonths ? ` · usually every ${s.expectEveryMonths} month${s.expectEveryMonths > 1 ? "s" : ""}` : ""}</span>
                      {late.some((l) => l.id === s.id) && <Badge tone="amber">late</Badge>}
                      <span className="ml-auto text-xs text-gray-500">{s.entries[0] ? `last ${fmtDate(s.entries[0].date)} · ${money(s.entries.reduce((t, e) => t + e.amount, 0))} all time` : "nothing yet"}</span>
                    </div>
                    {s.notes && <p className="mt-1 text-xs text-gray-500">{s.notes}</p>}
                    <details className="mt-1"><summary className="cursor-pointer text-xs text-gray-500">Edit</summary>
                      <form action={saveSource} className="mt-2 grid gap-2 sm:grid-cols-2"><input aria-label="Name" type="hidden" name="id" value={s.id} /><input name="name" defaultValue={s.name} className="input" /><Select name="kind" defaultValue={s.kind} options={INCOME_KINDS.map((k) => ({ value: k, label: k }))} /><input aria-label="Pays every N months" name="expectEveryMonths" type="number" min={0} defaultValue={s.expectEveryMonths ?? ""} placeholder="Pays every N months" className="input" /><input aria-label="e.g. 3 points on Song X" name="notes" defaultValue={s.notes ?? ""} placeholder="e.g. 3 points on Song X" className="input" /><button className="btn-secondary btn-sm w-fit">Save</button></form>
                      <form action={deleteSource} className="mt-1"><input type="hidden" name="id" value={s.id} /><button className="text-xs text-red-600">Remove</button></form>
                    </details>
                  </li>
                ))}
              </ul>
            )}
            <details className="mt-3 text-sm"><summary className="cursor-pointer text-gray-600">Add a source</summary>
              <form action={saveSource} className="mt-2 grid gap-2 sm:grid-cols-2"><input aria-label="Label or company" name="name" required placeholder="Label or company" className="input" /><Select name="kind" defaultValue="Producer points" options={INCOME_KINDS.map((k) => ({ value: k, label: k }))} /><input aria-label="Pays every N months" name="expectEveryMonths" type="number" min={0} placeholder="Pays every N months" className="input" /><input aria-label="Deal notes: points, recoup, split" name="notes" placeholder="Deal notes: points, recoup, split" className="input" /><button className="btn-secondary btn-sm w-fit">Add</button></form>
            </details>
          </Card>
        </div>
        <div className="space-y-6">
          <Card title="Log a payment">
            <form action={addIncome} className="space-y-3">
              <Field label="From"><Select name="sourceId" placeholder="(not a saved source)" options={sources.map((s) => ({ value: s.id, label: s.name }))} /></Field>
              <Field label="Kind (if not a saved source)"><Select name="kind" defaultValue="Other" options={INCOME_KINDS.map((k) => ({ value: k, label: k }))} /></Field>
              <Field label="Amount ($)"><input name="amount" inputMode="decimal" required className="input" /></Field>
              <Field label="Date received"><input name="date" type="date" defaultValue={toDateInput(new Date())} className="input" /></Field>
              <Field label="Statement period"><input name="period" placeholder="Q2 2026" className="input" /></Field>
              <Field label="Song"><input name="songTitle" className="input" /></Field>
              <Field label="Release"><Select name="releaseId" placeholder="—" options={releases.map((r) => ({ value: r.id, label: r.title }))} /></Field>
              <Field label="Notes"><input name="notes" className="input" /></Field>
              <button className="btn-primary w-full">Add</button>
            </form>
            <p className="mt-3 text-xs text-gray-500">Anything you invoiced is already counted; don&apos;t log those here.</p>
          </Card>
          {bySong.length > 0 && (
            <Card title="Top earners (all time)">
              <ul className="space-y-1 text-sm">{bySong.map(([k, v]) => <li key={k} className="flex justify-between"><span className="truncate">{k}</span><span className="tabular-nums">{money(v)}</span></li>)}</ul>
            </Card>
          )}
        </div>
      </div>
    </>
  );
}
