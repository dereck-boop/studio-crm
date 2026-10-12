import { notFound } from "next/navigation";
import { db } from "@/lib/db";
import { requireUser } from "@/lib/auth";
import { fmtDate, money } from "@/lib/format";
import { priceLinks, valueStale } from "@/lib/gear";
import { GearForm } from "@/components/GearForm";
import { Card, PageHeader } from "@/components/ui";
import { deleteEquipment, updateEquipment } from "../actions";

export default async function GearPage({ params }: { params: Promise<{ id: string }> }) {
  const user = await requireUser();
  const { id } = await params;
  const g = await db.equipment.findFirst({ where: { id, studioId: user.studioId } });
  if (!g) notFound();
  const rooms = await db.room.findMany({ where: { studioId: user.studioId }, select: { name: true } });
  const change = g.purchasePrice && g.currentValue != null ? Math.round(((g.currentValue - g.purchasePrice) / g.purchasePrice) * 100) : null;

  return (
    <>
      <PageHeader title={g.name} subtitle={[g.category, [g.make, g.model].filter(Boolean).join(" "), g.serialNumber && `S/N ${g.serialNumber}`].filter(Boolean).join(" · ")} />
      <div className="grid gap-6 lg:grid-cols-3">
        <div className="lg:col-span-2">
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
            <div className="text-3xl font-semibold text-gray-900">{g.currentValue != null ? money(g.currentValue) : "Not valued"}</div>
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
