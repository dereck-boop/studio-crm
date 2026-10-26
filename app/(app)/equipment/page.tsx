import Link from "next/link";
import { db } from "@/lib/db";
import { requireUser } from "@/lib/auth";
import { fmtDate, fullName, money } from "@/lib/format";
import { valueStale } from "@/lib/gear";
import { GearForm } from "@/components/GearForm";
import { Badge, Card, Empty, PageHeader, Stat } from "@/components/ui";
import { createEquipment } from "./actions";

const STATUS_LABEL = { AVAILABLE: "In service", CHECKED_OUT: "Out", REPAIR: "Repair", RETIRED: "Retired" } as const;

export const metadata = { title: "Equipment" };

export default async function EquipmentPage({ searchParams }: { searchParams: Promise<{ category?: string; q?: string }> }) {
  const user = await requireUser();
  const { category, q } = await searchParams;
  const [all, rooms] = await Promise.all([
    db.equipment.findMany({
      where: { studioId: user.studioId },
      orderBy: [{ category: "asc" }, { name: "asc" }],
      include: { checkouts: { where: { checkedInAt: null }, include: { contact: { select: { firstName: true, lastName: true } } } }, _count: { select: { issues: { where: { resolvedAt: null } } } } },
    }),
    db.room.findMany({ where: { studioId: user.studioId }, select: { name: true } }),
  ]);
  const active = all.filter((g) => g.status !== "RETIRED");
  const needle = q?.toLowerCase();
  const gear = all.filter((g) =>
    (!category || g.category === category) &&
    (!needle || [g.name, g.make, g.model, g.serialNumber].some((v) => v?.toLowerCase().includes(needle))),
  );
  const categories = [...new Set(all.map((g) => g.category).filter(Boolean))] as string[];
  const locations = [...new Set([...rooms.map((r) => r.name), ...all.map((g) => g.location).filter(Boolean)])] as string[];
  const stale = active.filter((g) => valueStale(g.valuedAt)).length;

  return (
    <>
      <PageHeader
        title="Equipment"
        subtitle="Your inventory for insurance and day-to-day tracking"
        actions={<><Link href="/equipment/scan" className="btn-primary">Scan / check out</Link><Link href={`/equipment/labels${category ? `?category=${encodeURIComponent(category)}` : ""}`} className="btn-secondary">Print labels</Link><a href="/equipment/export" className="btn-secondary">Download for insurance (CSV)</a></>}
      />
      <div className="mb-6 grid gap-4 sm:grid-cols-3">
        <Stat label="Current value (in service)" value={money(active.reduce((s, g) => s + (g.currentValue ?? 0), 0))} />
        <Stat label="Paid" value={money(active.reduce((s, g) => s + (g.purchasePrice ?? 0), 0))} hint={`${active.length} items`} />
        <Stat label="Values to re-check" value={stale} hint="Never valued, or over a year ago" />
      </div>
      <div className="grid gap-6 lg:grid-cols-3">
        <div className="lg:col-span-2">
          <form className="mb-3 flex flex-wrap gap-2">
            <input aria-label="Search name, make, model, serial" name="q" defaultValue={q ?? ""} placeholder="Search name, make, model, serial" className="input w-64" />
            <select aria-label="Category" name="category" defaultValue={category ?? ""} className="input w-auto">
              <option value="">All categories</option>
              {categories.map((c) => <option key={c}>{c}</option>)}
            </select>
            <button className="btn-secondary">Filter</button>
          </form>
          <div className="card overflow-x-auto">
            {gear.length === 0 ? <Empty>{all.length ? "Nothing matches." : "No gear yet. Add your first item on the right."}</Empty> : (
              <table className="data-table">
                <thead><tr><th>Item</th><th>Category</th><th>Serial</th><th>Location</th><th className="text-right">Paid</th><th className="text-right">Value</th><th /></tr></thead>
                <tbody>
                  {gear.map((g) => (
                    <tr key={g.id} className={g.status === "RETIRED" ? "opacity-50" : ""}>
                      <td><Link href={`/equipment/${g.id}`} className="font-medium link">{g.name}</Link>{(g.make || g.model) && <div className="text-xs text-gray-500">{[g.make, g.model].filter(Boolean).join(" ")}</div>}</td>
                      <td>{g.category}</td>
                      <td className="font-mono text-xs">{g.serialNumber}</td>
                      <td>{g.location}</td>
                      <td className="text-right tabular-nums">{g.purchasePrice != null ? money(g.purchasePrice) : ""}</td>
                      <td className="text-right tabular-nums">
                        {g.currentValue != null ? money(g.currentValue) : <span className="text-gray-400">—</span>}
                        {g.status !== "RETIRED" && valueStale(g.valuedAt) && <div className="text-[11px] text-amber-600">{g.valuedAt ? `checked ${fmtDate(g.valuedAt)}` : "not valued"}</div>}
                      </td>
                      <td className="whitespace-nowrap">
                        {g.status !== "AVAILABLE" && <Badge tone={g.status === "REPAIR" ? "amber" : "gray"}>{STATUS_LABEL[g.status]}</Badge>}
                        {g.checkouts[0] && <div className="text-[11px] text-gray-500">{g.checkouts[0].contact ? fullName(g.checkouts[0].contact) : g.checkouts[0].outTo}{g.checkouts[0].dueBackAt && `, due ${fmtDate(g.checkouts[0].dueBackAt)}`}</div>}
                        {g._count.issues > 0 && <div><Badge tone="red">{g._count.issues} issue{g._count.issues === 1 ? "" : "s"}</Badge></div>}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        </div>
        <Card title="Add gear">
          <GearForm locations={locations} action={createEquipment}>
            <div className="flex items-center gap-3 sm:col-span-2">
              <button className="btn-primary">Add</button>
              <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="addAnother" defaultChecked /> Add another after this</label>
            </div>
          </GearForm>
        </Card>
      </div>
    </>
  );
}
