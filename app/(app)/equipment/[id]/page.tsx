import { notFound } from "next/navigation";
import { db } from "@/lib/db";
import { requireUser } from "@/lib/auth";
import Link from "next/link";
import { fmtDate, fmtDateTime, fullName, money } from "@/lib/format";
import { INACTIVE_BOOKING } from "@/lib/status";
import { GearCheck } from "@/components/GearCheck";
import { labelCode, priceLinks, valueStale } from "@/lib/gear";
import { GearForm } from "@/components/GearForm";
import { Badge, Card, Field, PageHeader } from "@/components/ui";
import { deleteEquipment, reportIssue, resolveIssue, updateEquipment } from "../actions";

export default async function GearPage({ params }: { params: Promise<{ id: string }> }) {
  const user = await requireUser();
  const { id } = await params;
  const g = await db.equipment.findFirst({
    where: { id, studioId: user.studioId },
    include: {
      issues: { orderBy: { createdAt: "desc" } },
      checkouts: { where: { checkedInAt: { not: null } }, orderBy: { checkedOutAt: "desc" }, take: 10, include: { contact: true } },
      reservations: { where: { booking: { endsAt: { gt: new Date() }, status: { notIn: INACTIVE_BOOKING } } }, include: { booking: true } },
    },
  });
  if (!g) notFound();
  const [rooms, contacts] = await Promise.all([
    db.room.findMany({ where: { studioId: user.studioId }, select: { name: true } }),
    db.contact.findMany({ where: { studioId: user.studioId }, orderBy: { firstName: "asc" }, select: { id: true, firstName: true, lastName: true } }),
  ]);
  const name = (cid: string | null) => { const c = contacts.find((x) => x.id === cid); return c ? fullName(c) : null; };
  const openIssues = g.issues.filter((i) => !i.resolvedAt);
  const change = g.purchasePrice && g.currentValue != null ? Math.round(((g.currentValue - g.purchasePrice) / g.purchasePrice) * 100) : null;

  return (
    <>
      <PageHeader
        title={g.name}
        subtitle={[g.category, [g.make, g.model].filter(Boolean).join(" "), g.serialNumber && `S/N ${g.serialNumber}`, `label ${labelCode(g)}`].filter(Boolean).join(" · ")}
        actions={<><Link href={`/equipment/labels?ids=${g.id}`} className="btn-secondary">Print label</Link><Link href="/equipment" className="btn-secondary">All gear</Link></>}
      />
      <div className="grid gap-6 lg:grid-cols-3">
        <div className="space-y-6 lg:col-span-2">
          <Card title="Where it is">
            <GearCheck studioId={user.studioId} gear={g} back={`/equipment/${g.id}`} />
            {g.reservations.length > 0 && (
              <div className="mt-4 border-t border-gray-100 pt-3 text-sm">
                <div className="label">Reserved for</div>
                <ul className="space-y-1">{g.reservations.sort((a, b) => a.booking.startsAt.getTime() - b.booking.startsAt.getTime()).map((r) => <li key={r.bookingId}><Link href={`/bookings/${r.bookingId}`} className="link">{r.booking.title}</Link> · {fmtDateTime(r.booking.startsAt)}{r.billable && <Badge tone="blue">billed</Badge>}</li>)}</ul>
              </div>
            )}
            {g.checkouts.length > 0 && (
              <details className="mt-4 border-t border-gray-100 pt-3 text-sm">
                <summary className="cursor-pointer text-gray-600">Past check-outs ({g.checkouts.length})</summary>
                <ul className="mt-2 divide-y divide-gray-100">
                  {g.checkouts.map((c) => <li key={c.id} className="py-1.5">{c.contact ? fullName(c.contact) : c.outTo} · {fmtDate(c.checkedOutAt)} to {fmtDate(c.checkedInAt)}{c.conditionIn && <span className="text-gray-500"> · back: {c.conditionIn}</span>}</li>)}
                </ul>
              </details>
            )}
          </Card>

          <Card title={`Damage and repairs${openIssues.length ? ` · ${openIssues.length} open` : ""}`}>
            {g.issues.length === 0 && <p className="mb-3 text-sm text-gray-500">Nothing logged. Note any damage here (with what it cost to fix) so it&apos;s on record for insurance and for billing whoever caused it.</p>}
            <ul className="mb-4 space-y-3">
              {g.issues.map((i) => (
                <li key={i.id} className={`rounded-md border p-3 text-sm ${i.resolvedAt ? "border-gray-200" : "border-red-200 bg-red-50/40"}`}>
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-medium">{i.description}</span>
                    <span className="text-xs text-gray-500">{fmtDate(i.createdAt)}</span>
                  </div>
                  {i.resolvedAt ? (
                    <p className="mt-1 text-xs text-gray-600">
                      Fixed {fmtDate(i.resolvedAt)}{i.resolution && `: ${i.resolution}`}{i.repairCost != null && ` · cost ${money(i.repairCost)}`}
                      {i.expenseId && <> · <Link href={`/expenses/${i.expenseId}`} className="link">expense</Link></>}
                      {i.invoiceId && <> · <Link href={`/invoices/${i.invoiceId}`} className="link">billed to {name(i.chargeTo) ?? "client"}</Link></>}
                    </p>
                  ) : (
                    <details className="mt-2">
                      <summary className="cursor-pointer text-xs link">Mark fixed{i.chargeTo && ` (charge ${name(i.chargeTo)})`}</summary>
                      <form action={resolveIssue} className="mt-2 grid gap-2 sm:grid-cols-2">
                        <input type="hidden" name="issueId" value={i.id} />
                        <Field label="What was done" className="sm:col-span-2"><input name="resolution" placeholder="e.g. Capsule replaced at the shop" className="input" /></Field>
                        <Field label="Repair cost ($)"><input name="repairCost" inputMode="decimal" defaultValue={i.repairCost != null ? String(i.repairCost / 100) : ""} className="input" /></Field>
                        <Field label="Paid to"><input name="vendor" placeholder="Repair shop" className="input" /></Field>
                        <label className="flex items-center gap-2 sm:col-span-2"><input type="checkbox" name="logExpense" defaultChecked /> Log the cost as a repair expense</label>
                        <Field label="Bill a client for it">
                          <select name="chargeTo" defaultValue={i.chargeTo ?? ""} className="input"><option value="">—</option>{contacts.map((c) => <option key={c.id} value={c.id}>{fullName(c)}</option>)}</select>
                        </Field>
                        <Field label="Amount to bill ($)"><input name="chargeAmount" inputMode="decimal" placeholder="same as cost" className="input" /></Field>
                        <label className="flex items-center gap-2 sm:col-span-2"><input type="checkbox" name="billClient" defaultChecked={!!i.chargeTo} /> Make an invoice for the client</label>
                        <div className="sm:col-span-2"><button className="btn-primary btn-sm">Mark fixed</button></div>
                      </form>
                    </details>
                  )}
                </li>
              ))}
            </ul>
            <details className="rounded-md border border-gray-200 p-3 text-sm">
              <summary className="cursor-pointer font-medium">Log damage or a problem</summary>
              <form action={reportIssue} className="mt-3 grid gap-2 sm:grid-cols-2">
                <input type="hidden" name="id" value={g.id} />
                <Field label="What's wrong" className="sm:col-span-2"><textarea name="description" required rows={2} className="input" /></Field>
                <Field label="Repair estimate ($)"><input name="repairCost" inputMode="decimal" className="input" /></Field>
                <Field label="Who caused it (to bill)">
                  <select name="chargeTo" className="input"><option value="">—</option>{contacts.map((c) => <option key={c.id} value={c.id}>{fullName(c)}</option>)}</select>
                </Field>
                <label className="flex items-center gap-2 sm:col-span-2"><input type="checkbox" name="sendToRepair" defaultChecked /> Take it out of service until it&apos;s fixed</label>
                <div className="sm:col-span-2"><button className="btn-secondary btn-sm">Log it</button></div>
              </form>
            </details>
          </Card>

          <Card title="Details">
            <GearForm gear={g} locations={rooms.map((r) => r.name)} action={updateEquipment}>
              <div className="flex flex-wrap items-center gap-3 sm:col-span-2">
                <button className="btn-primary">Save</button>
                <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="confirmValue" /> I re-checked the value today</label>
              </div>
            </GearForm>
            <form action={deleteEquipment} className="mt-4 border-t border-gray-100 pt-4">
              <input type="hidden" name="id" value={id} />
              <button className="btn-danger btn-sm">Delete item</button>
            </form>
          </Card>
        </div>
        <div className="space-y-6">
          <Card title="Value">
            <div className="font-display text-4xl text-gray-900">{g.currentValue != null ? money(g.currentValue) : "Not valued"}</div>
            <p className="mt-1 text-sm text-gray-500">
              {g.valuedAt ? `Checked ${fmtDate(g.valuedAt)}` : "No value recorded yet"}
              {change != null && ` · ${change >= 0 ? "+" : ""}${change}% vs. the ${money(g.purchasePrice!)} paid`}
            </p>
            {valueStale(g.valuedAt) && <p className="mt-2 text-sm text-amber-700">Worth a fresh check before your next insurance renewal.</p>}
            <div className="mt-4 text-sm font-medium text-gray-700">Check current prices</div>
            <ul className="mt-1 space-y-1 text-sm">
              {priceLinks(g).map((l) => <li key={l.href}><a href={l.href} target="_blank" rel="noreferrer" className="link">{l.label} ↗</a></li>)}
            </ul>
            <p className="mt-3 text-xs text-gray-500">Sold listings show what the item really goes for used. Insurers often want replacement cost, so compare with the new price too, then enter the figure above and tick &ldquo;re-checked&rdquo;.</p>
            {g.photoUrl && <a href={g.photoUrl} target="_blank" rel="noreferrer" className="mt-4 block text-sm link">View photo ↗</a>}
          </Card>
        </div>
      </div>
    </>
  );
}
